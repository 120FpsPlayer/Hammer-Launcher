'use strict';

const crypto = require('node:crypto');
const { ButtonStyle, MessageFlags } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const invites = require('./invites');
const profile = require('../lib/profile');
const rewardsLib = require('./giveawayrewards');
const { e, ce, mlotki, COLORS } = require('../lib/theme');
const { UserError, embed, ts, truncate, sendToChannel, plural, count } = require('../lib/utils');
const { slash } = require('../lib/commandsPl');
const { container, text, divider, btn, row, header, v2, linkBtn, channelUrl } = require('../lib/v2');

/**
 * Giveaways: /giveaway start posts a card with an "Enter" button. Entries are stored in
 * data/db.json, so a restart doesn't lose anything. A ticker ends giveaways on time.
 *
 * Who can enter (all optional – giveaways from before a requirement existed simply don't have it):
 *   requiredRoleId   members with this role
 *   buyersOnly       customers: at least one completed order, or the Customer role
 *   minInvites       members with at least this many valid invites (features/invites.js – verified and still here)
 *   premiumOnly      (Hammer Launcher's server) members whose Discord account is linked to a Minecraft account – the
 *                    link the launcher proves (src/web/profiles.js). The panel, /giveaway and Hammer AI turn it on
 *                    by default; off = everyone, for a giveaway of something outside the launcher.
 * All of them are checked again for whoever is drawn: a role can be taken away, invites drop when invited members leave.
 *
 * Prizes the bot hands out by itself (both optional, both can stand together; src/features/ai/prizes.js does it):
 *   plusDays         Hammer+ for this many days (0 = forever) – a code for the winner's Minecraft account
 *   hammers          młotki 🔨 for EACH winner – into the wallet of the Minecraft account the winner names (the
 *                    launcher's „Sklep”, src/web/shop.js). Hammer Launcher's server only, and only with the website on.
 *   rewards          (newer giveaways – the panel's prize picker, /giveaway start nagroda, Hammer AI) the prizes picked
 *                    from everything there is: młotki, Hammer+, any look of the Sklep or an item on a code – the same
 *                    for every winner, or per place (src/features/giveawayrewards.js); place { winner: 1, 2, … }.
 *                    Such a giveaway keeps hammers / plusDays null – its prize is the list, never the name's words.
 *   asCode           (the panel's „Nagroda jako kod”, on by default there, in /giveaway and in Hammer AI) the winner gets
 *                    the prize as a one-use gift code („Kod-prezent”, src/web/giftcodes.js) instead of naming a
 *                    Minecraft account: „Odbierz nagrodę” shows the code (and sends it by DM), the winner types it in
 *                    Hammer Launcher → Skórka → „Mam kod”. Its prize is always the `rewards` list (młotki and Hammer+
 *                    given beside it join it). Giveaways made before keep the nick.
 */

const MAX_HAMMERS = 100_000; // młotki one winner can get (= shop.MAX_PRIZE)
const numberPl = (n) => Number(n).toLocaleString('pl-PL');
/** "1 000 młotków" */
const hammersText = (n) => `${numberPl(n)} ${plural(n, 'młotek', 'młotki', 'młotków')}`;
/** The młotki each winner of this giveaway gets – 0 when it has none (every giveaway from before the option). */
const hammersOf = (gw) => (Number.isInteger(gw?.hammers) && gw.hammers >= 1 && gw.hammers <= MAX_HAMMERS ? gw.hammers : 0);
/** Can this bot pay młotki right now? The wallets live in the website's file – it must be Hammer Launcher's, and read. */
const hammersReady = () => profile.launcher && require('../web/store').isLoaded();
/** Does this giveaway pay młotki to anybody (either way of writing it)? Said before starting or rerolling it. */
const paysHammers = (gw) => Boolean(hammersOf(gw)) || rewardsLib.paysHammers(gw?.rewards);
/** The place this winner was drawn for (1, 2, …) – written at the draw; the order of the winners for older ones. */
const placeOf = (gw, userId) => gw.place?.[userId] ?? Math.max(1, gw.winners.indexOf(userId) + 1);
/** The picked prizes of this winner's place, as the giveaway lists them (Hammer+ included). */
const placeRewards = (gw, userId) => (gw.rewards ? rewardsLib.forPlace(gw.rewards, placeOf(gw, userId)) : []);

/**
 * Hammer+ forever (the owner, 17 December): a member who has it gets nothing from a Hammer+ prize – a giveaway whose
 * every prize is Hammer+ refuses them (entryBlock), and from one with other prizes too they get the rest, never the
 * Hammer+ part (rewardsFor, prizes.js claimHammers). The account comes from src/features/plusrole.js – a code written
 * for their Discord, a code their launcher holds, the website's profile link. Hammer Launcher's server only.
 */
const foreverOf = (guildId, userId) => (profile.launcher && guildId && userId ? require('./plusrole').foreverOf(guildId, String(userId)) : null);
/** Is every prize of this giveaway Hammer+, whichever place (the older field plusDays without młotki too)? */
const plusOnly = (gw) => (gw?.rewards ? rewardsLib.onlyPlus(rewardsLib.allParts(gw.rewards)) : Number.isInteger(gw?.plusDays) && gw.plusDays >= 0 && !hammersOf(gw));
/** Does it give Hammer+ at all – alone or beside other prizes? */
const givesPlus = (gw) => (gw?.rewards ? rewardsLib.allParts(gw.rewards).some((p) => p.type === 'plus') : Number.isInteger(gw?.plusDays) && gw.plusDays >= 0);
/** Is the Hammer+ of this winner's prize left out, because they have Hammer+ forever? */
const plusSkipped = (gw, userId) => placeRewards(gw, userId).some((p) => p.type === 'plus') && Boolean(foreverOf(gw.guildId, userId));
/** What this winner of a giveaway with picked prizes gets – [] for one without (the team, or the older fields); without
 * the Hammer+ part for a winner who has Hammer+ forever. */
const rewardsFor = (gw, userId) => {
  const set = placeRewards(gw, userId);
  return plusSkipped(gw, userId) ? set.filter((p) => p.type !== 'plus') : set;
};

const editTimers = new Map();

/**
 * „Tylko Minecraft premium” (the owner, 22 December: members without the bought game joined, won, and could not take a
 * prize that goes to a Minecraft account): the member's Discord account must be linked to a Minecraft account on the
 * website's profile – a link only the launcher can make, from a Minecraft sign-in Mojang checked (src/web/profiles.js).
 * Launcher server only; the owner picks it per giveaway (a giveaway for something outside the launcher is for everyone).
 */
const premiumReady = () => profile.launcher && require('../web/store').isLoaded();
const premiumAccounts = (userId) => (premiumReady() && userId ? require('../web/profiles').accountsOf(String(userId)) : []);
const hasPremium = (userId) => premiumAccounts(userId).length > 0;
/** The winners still holding a win they have not claimed whose Discord account has no Minecraft account linked. */
const unverifiedWinners = (gw) => (premiumReady() ? current(gw).filter((id) => !gw.claims?.[id] && !hasPremium(id)) : []);
/** How a member links the accounts – the words of the refusal and of the winners' card. */
const PREMIUM_STEPS =
  '1. Otwórz **Hammer Launcher** i zaloguj się kontem Microsoft – tym, na którym masz Minecrafta.\n' +
  '2. Wejdź w **Ustawienia → Konta Microsoft** i kliknij **„Zobacz swój profil”**.\n' +
  '3. Na stronie zaloguj się **tym kontem Discord** i potwierdź połączenie.\n' +
  '4. Wróć tutaj i kliknij **Dołącz** jeszcze raz.';
const siteUrl = () => {
  const { env } = require('../env');
  return env.web?.enabled !== false && /^https?:\/\//.test(String(env.web?.publicUrl ?? '')) ? String(env.web.publicUrl).replace(/\/+$/, '') : '';
};

function all(guildId) {
  return Object.values(db.guild(guildId).giveaways);
}

/** The winners who still count – without those replaced by a reroll. */
const current = (gw) => gw.winners.filter((id) => !(gw.rerolledOut ?? []).includes(id));

function card(guild, gw) {
  const ended = gw.ended;
  const c = container(ended ? COLORS.muted : COLORS.brand);
  const lines = [
    `# ${e(guild, 'gift')} ${gw.prize}`,
    gw.description ? `${gw.description}\n` : '',
    ended ? `**Zakończony:** ${ts(gw.endsAt, 'R')}` : `**Koniec:** ${ts(gw.endsAt, 'R')} (${ts(gw.endsAt, 'f')})`,
    `**Zwycięzcy:** ${gw.winnersCount}${' '}·${' '}**Uczestnicy:** ${gw.entries.length}`,
    `**Organizator:** <@${gw.hostId}>`,
  ];
  if (hammersOf(gw)) {
    lines.splice(1, 0, `${e(guild, 'mlotek')} **${hammersText(gw.hammers)}** do wydania w Sklepie Hammer Launchera${gw.winnersCount > 1 ? ' – dla **każdego** zwycięzcy' : ''}`);
  }
  if (rewardsLib.hasAny(gw.rewards)) {
    const said = rewardsLib.discordLines(gw.rewards, gw.winnersCount).map((l) => mlotki(guild, l));
    lines.splice(1, 0, ...said, gw.asCode ? '-# Zwycięzca dostanie kod-prezent – wpisze go w Hammer Launcherze: Skórka → „Mam kod”.' : '-# Bot wyda nagrodę sam – na konto Minecraft, które poda zwycięzca.');
  }
  if (gw.requiredRoleId) lines.push(`**Wymagana rola:** <@&${gw.requiredRoleId}>`);
  if (gw.buyersOnly) lines.push(`${e(guild, 'cart')} Tylko dla klientów`);
  if (gw.minInvites) lines.push(`📨 Trzeba zaprosić co najmniej **${gw.minInvites}** ${plural(gw.minInvites, 'osobę', 'osoby', 'osób')}`);
  if (gw.premiumOnly) lines.push('🎮 Tylko dla graczy z **Minecraft premium** – konto Minecraft połączone z Discordem (kliknij **Dołącz**, a bot powie, jak je połączyć)');
  header(c, lines.filter(Boolean).join('\n'), guild.iconURL?.({ size: 256 }));
  c.addSeparatorComponents(divider());
  if (ended) {
    c.addTextDisplayComponents(
      text(current(gw).length ? `### ${e(guild, 'trophy')} Zwycięzcy\n${winnersList(gw, current(gw))}` : '### 😢 Brak ważnych zgłoszeń – tym razem bez zwycięzcy.'),
    );
  } else {
    const recheck = gw.requiredRoleId || gw.buyersOnly || gw.minInvites || gw.premiumOnly ? ' – wtedy wymagania są sprawdzane ponownie' : '';
    c.addTextDisplayComponents(text(`-# Kliknij **Dołącz**, żeby wziąć udział. Kliknij jeszcze raz, żeby się wypisać. Zwycięzcy zostaną wylosowani, gdy skończy się czas${recheck}.`));
    c.addActionRowComponents(row(btn(`gw:enter:${gw.id}`, 'Dołącz', ce(guild, 'gift'), ButtonStyle.Primary)));
  }
  return v2(c);
}

/** "<@1>, <@2>" – with places their medals in place order: "🥇 <@1> · 🥈 <@2>". */
function winnersList(gw, ids) {
  if (!gw.rewards?.places?.length) return ids.map((id) => `<@${id}>`).join(', ');
  return [...ids].sort((a, b) => placeOf(gw, a) - placeOf(gw, b)).map((id) => `${rewardsLib.medal(placeOf(gw, id) <= gw.rewards.places.length ? placeOf(gw, id) : null)} <@${id}>`).join(' · ');
}

/**
 * The places of the winners just drawn (giveaways with picked prizes): the first draw in order – 1, 2, 3…; a reroll
 * fills the places of the winners it replaced first, the lowest first, then the next numbers (they get „Pozostali”).
 */
function seat(gw, fresh, reroll) {
  if (!gw.rewards) return;
  if (!reroll) {
    gw.place = Object.fromEntries(fresh.map((id, i) => [id, i + 1]));
    return;
  }
  gw.place ??= {};
  const out = new Set(gw.rerolledOut ?? []);
  const held = new Set(gw.winners.filter((id) => !out.has(id) && !fresh.includes(id)).map((id) => gw.place[id]).filter(Number.isInteger));
  const top = Math.max(gw.winnersCount ?? 1, ...Object.values(gw.place).filter(Number.isInteger));
  const free = [];
  for (let p = 1; p <= top; p += 1) if (!held.has(p)) free.push(p);
  let next = top;
  for (const id of fresh) gw.place[id] = free.length ? free.shift() : (next += 1);
}

/** Does the set of this place give only Hammer+ (nothing to a member with Hammer+ forever)? */
const plusOnlyPlace = (gw, place) => rewardsLib.onlyPlus(rewardsLib.forPlace(gw.rewards, place));

/**
 * The places the next `n` winners will take – the same numbers seat() gives them (a reroll: the places of the unclaimed
 * winners it replaces first, then the next numbers). Known before the draw, so a member with Hammer+ forever is drawn
 * only while a place with more than Hammer+ is still free for them.
 */
function placesAhead(gw, n, reroll, replaced = null) {
  if (!reroll) return Array.from({ length: n }, (_, i) => i + 1);
  const place = gw.place ?? {};
  const out = new Set([...(gw.rerolledOut ?? []), ...(replaced ?? gw.winners.filter((id) => !gw.claims?.[id]))]);
  const held = new Set(gw.winners.filter((id) => !out.has(id)).map((id) => place[id]).filter(Number.isInteger));
  const top = Math.max(gw.winnersCount ?? 1, ...Object.values(place).filter(Number.isInteger));
  const free = [];
  for (let p = 1; p <= top; p += 1) if (!held.has(p)) free.push(p);
  let next = top;
  return Array.from({ length: n }, () => (free.length ? free.shift() : (next += 1)));
}

/**
 * After seat(): a winner with Hammer+ forever on a place that gives only Hammer+ swaps places with a fresh winner
 * without it whose place gives more – so the Hammer+ goes to someone it helps, and the młotki / looks to them.
 */
function fitForever(gw, fresh) {
  if (!gw.rewards?.places?.length || !givesPlus(gw)) return;
  const forever = new Set(fresh.filter((id) => foreverOf(gw.guildId, id)));
  for (const id of forever) {
    if (!plusOnlyPlace(gw, gw.place[id])) continue;
    const other = fresh.find((x) => !forever.has(x) && !plusOnlyPlace(gw, gw.place[x]));
    if (other) [gw.place[id], gw.place[other]] = [gw.place[other], gw.place[id]];
  }
}

async function fetchMessage(guild, gw) {
  const channel = guild.channels.cache.get(gw.channelId);
  if (!channel || !gw.messageId) return null; // without an ID Discord would hand back the channel's last messages
  return channel.messages.fetch(gw.messageId).catch(() => null);
}

function scheduleEdit(guild, gw) {
  if (editTimers.has(gw.id)) return;
  const timer = setTimeout(async () => {
    editTimers.delete(gw.id);
    const msg = await fetchMessage(guild, gw);
    if (msg) await msg.edit(card(guild, gw)).catch(() => null);
  }, 4000);
  timer.unref?.();
  editTimers.set(gw.id, timer);
}

async function start(guild, host, { prize, durationMs = null, endsAt = null, winners, description, channel, requiredRole, buyersOnly = false, minInvites = null, ping, plusDays = null, hammers = null, rewards = null, asCode = false, premiumOnly = false }) {
  // the panel's calendar gives the end itself (endsAt, ms); /giveaway and Hammer AI give how long (durationMs)
  if (endsAt !== null && endsAt !== undefined) durationMs = Number(endsAt) - Date.now();
  if (!Number.isFinite(durationMs)) throw new UserError('Wybierz, kiedy giveaway ma się skończyć.');
  const winnersCount = Math.max(1, Math.min(20, winners || 1));
  // Prizes picked from the list (the panel, /giveaway nagroda, Hammer AI): młotki / Hammer+ given beside it join everyone's.
  // As a gift code the whole prize is such a list – młotki / Hammer+ alone too.
  let picked = null;
  if (asCode && profile.launcher && (rewards == null || rewards === '') && (hammers || (Number.isInteger(plusDays) && plusDays >= 0))) rewards = { all: [] };
  if (rewards !== null && rewards !== undefined) {
    const spec = { ...Object(rewards), all: [...(Array.isArray(rewards.all) ? rewards.all : [])] };
    if (hammers) spec.all.push({ type: 'hammers', amount: hammers });
    if (Number.isInteger(plusDays) && plusDays >= 0) spec.all.push({ type: 'plus', days: plusDays });
    picked = rewardsLib.clean(spec, { winners: winnersCount, at: Date.now() + durationMs });
    if (picked) {
      if (!profile.launcher) throw new UserError('Nagrody, które bot wydaje sam (młotki, Hammer+, rzeczy ze Sklepu), są tylko na serwerze Hammer Launchera.');
      if (rewardsLib.needsShop(rewardsLib.allParts(picked)) && !hammersReady()) {
        throw new UserError('Strona Hammer Launchera jest wyłączona, a portfele i rzeczy ze Sklepu są przy niej – giveawayu z tymi nagrodami nie da się teraz zacząć.');
      }
      hammers = null;
      plusDays = null;
    }
  }
  // „Nagroda jako kod”: the codes live with the website (src/web/giftcodes.js) – it must be there.
  const giftCode = Boolean(asCode && picked);
  if (giftCode && !hammersReady()) throw new UserError('Strona Hammer Launchera jest wyłączona, a kody-prezenty są przy niej – wyłącz „Nagroda jako kod” albo spróbuj za chwilę.');
  const title = String(prize ?? '').trim() || rewardsLib.nameOf(picked);
  if (!title) throw new UserError('Wpisz, co można wygrać – albo wybierz nagrodę z listy, wtedy nazwie się sama.');
  if (hammers !== null && hammers !== undefined && hammers !== 0) {
    if (!Number.isInteger(hammers) || hammers < 1 || hammers > MAX_HAMMERS) throw new UserError(`Młotki dla zwycięzcy: liczba całkowita od 1 do ${numberPl(MAX_HAMMERS)}.`);
    if (!profile.launcher) throw new UserError('Młotki są walutą Hammer Launchera – na tym serwerze nie można ich rozdawać.');
    if (!hammersReady()) throw new UserError('Strona Hammer Launchera jest wyłączona, a portfele z młotkami są przy niej – giveawayu z młotkami nie da się teraz zacząć.');
  }
  if (premiumOnly) {
    if (!profile.launcher) throw new UserError('Sprawdzanie konta Minecraft (tylko premium) działa tylko na serwerze Hammer Launchera.');
    if (!premiumReady()) throw new UserError('Strona Hammer Launchera jest wyłączona, a połączone konta Minecraft są przy niej – wyłącz „Tylko Minecraft premium” albo spróbuj za chwilę.');
  }
  if (durationMs < 60_000) throw new UserError('Giveaway musi trwać co najmniej 1 minutę.');
  if (durationMs > 60 * 86_400_000) throw new UserError('Giveaway może trwać najwyżej 60 dni.');
  if (minInvites && config.invites.enabled === false) {
    throw new UserError('Śledzenie zaproszeń jest wyłączone (`invites.enabled` w config.json) – giveaway nie może wymagać zaproszeń.');
  }
  const target = channel ?? guild.channels.cache.get(db.channelId(guild.id, 'giveaways'));
  if (!target?.isTextBased?.()) throw new UserError(`Wybierz kanał – nie ma jeszcze kanału z giveawayami (użyj \`${slash('build')}\`).`);

  const gw = {
    id: crypto.randomBytes(4).toString('hex'),
    guildId: guild.id,
    channelId: target.id,
    messageId: null,
    prize: truncate(title, 120),
    description: description ? truncate(description, 600) : null,
    winnersCount,
    endsAt: Math.round(Date.now() + durationMs),
    hostId: host.id,
    requiredRoleId: requiredRole?.id ?? null,
    buyersOnly: Boolean(buyersOnly),
    minInvites: minInvites ? Math.max(1, Math.min(100, Math.trunc(minInvites))) : null,
    // A Hammer+ prize and its length (0 = forever) – the AI assistant issues the code itself (src/features/ai/prizes.js).
    plusDays: Number.isInteger(plusDays) && plusDays >= 0 && plusDays <= 3650 ? plusDays : null,
    // Młotki for each winner – the bot pays them into the wallet of the Minecraft account the winner names.
    hammers: hammers || null,
    ...(picked && { rewards: picked }),
    ...(giftCode && { asCode: true }), // the winner gets a gift code („Kod-prezent”) – no Minecraft nick
    ...(premiumOnly && { premiumOnly: true }), // only members with a Minecraft account linked to their Discord
    entries: [],
    winners: [],
    ended: false,
    createdAt: Date.now(),
  };
  const payload = card(guild, gw);
  const pingRole = ping ? db.roleId(guild.id, 'pingGiveaways') : null;
  if (pingRole) {
    payload.components[0].addTextDisplayComponents(text(`-# 🔔 <@&${pingRole}>`));
    payload.allowedMentions = { roles: [pingRole] };
  }
  const message = await target.send(payload);
  gw.messageId = message.id;
  db.guild(guild.id).giveaways[gw.id] = gw;
  db.save();
  return { gw, message };
}

// ───────────── Editing a running giveaway ─────────────

const MIN_LEFT = 60_000; // an edited end is at least a minute away
const MAX_AHEAD = 60 * 86_400_000; // and at most 60 days from now – as a new giveaway

/**
 * The prizes the bot hands out as the panel's picker holds them ({ all, places } of { type, amount | days | key }):
 * the picked rewards, or an older giveaway's młotki / Hammer+ (from /giveaway without „nagroda”) as one set – null
 * when the bot gives nothing itself.
 */
function specOf(gw) {
  const part = (p) => (p.type === 'hammers' ? { type: p.type, amount: p.amount } : p.type === 'plus' ? { type: p.type, days: p.days } : { type: p.type, key: p.key, ...(p.name && { name: p.name }) });
  if (gw.rewards) return { all: (gw.rewards.all ?? []).map(part), ...(gw.rewards.places?.length && { places: gw.rewards.places.map((set) => set.map(part)) }) };
  const all = [...(hammersOf(gw) ? [{ type: 'hammers', amount: gw.hammers }] : []), ...(Number.isInteger(gw.plusDays) && gw.plusDays >= 0 ? [{ type: 'plus', days: gw.plusDays }] : [])];
  return all.length ? { all } : null;
}
/** One string per prize set, the order inside a set not counted – to see whether the picker changed anything. */
const specKey = (spec) => {
  const set = (list) => (Array.isArray(list) ? list.map((p) => `${p?.type}:${p?.amount ?? p?.days ?? p?.key ?? ''}`).sort().join(',') : '');
  if (!spec || (!set(spec.all) && !(spec.places ?? []).length)) return '';
  return [set(spec.all), ...(spec.places ?? []).map(set)].join('|');
};

/**
 * Changes a running giveaway – the panel's „Edytuj” (the owner, 20 December: „żebym mógł zmienić, edytować giveaway,
 * datę itd.”): its end (endsAt, ms), name, description, the number of winners, who may join (requiredRole: a role or
 * null), the invites needed, the prizes the bot hands out (rewards as the picker holds them, null = none) and „Nagroda
 * jako kod”. Only the keys given change. Who already joined stays in – the requirements are checked again at the draw,
 * as the card says. The card on Discord is drawn again in place. → { gw, changes: [{ what, from, to }] }
 */
async function edit(guild, gw, wanted = {}, { by = null, now = Date.now() } = {}) {
  if (gw.ended) throw new UserError('Ten giveaway już się zakończył – zmienić można tylko trwający.');
  if (drawing.has(gw.id)) throw new UserError('Zwycięzcy tego giveawayu są właśnie losowani – nie da się go teraz zmienić.');
  const has = (key) => wanted[key] !== undefined;
  const next = {};
  if (has('endsAt')) {
    const endsAt = Math.round(Number(wanted.endsAt));
    if (!Number.isFinite(endsAt)) throw new UserError('Wybierz, kiedy giveaway ma się skończyć.');
    if (endsAt < now + MIN_LEFT) throw new UserError('Koniec giveawayu musi być w przyszłości – co najmniej minutę od teraz.');
    if (endsAt > now + MAX_AHEAD) throw new UserError('Giveaway może się skończyć najpóźniej za 60 dni.');
    next.endsAt = endsAt;
  }
  if (has('winners')) {
    const winners = Number(wanted.winners);
    if (!Number.isInteger(winners) || winners < 1 || winners > 20) throw new UserError('Liczba zwycięzców: od 1 do 20.');
    next.winnersCount = winners;
  }
  if (has('description')) next.description = String(wanted.description ?? '').trim() ? truncate(String(wanted.description).trim(), 600) : null;
  if (has('requiredRole')) next.requiredRoleId = wanted.requiredRole?.id ?? null;
  if (has('premiumOnly')) {
    const premium = Boolean(wanted.premiumOnly);
    if (premium && !profile.launcher) throw new UserError('Sprawdzanie konta Minecraft (tylko premium) działa tylko na serwerze Hammer Launchera.');
    if (premium && !gw.premiumOnly && !premiumReady()) throw new UserError('Strona Hammer Launchera jest wyłączona, a połączone konta Minecraft są przy niej – spróbuj za chwilę.');
    next.premiumOnly = premium;
  }
  if (has('minInvites')) {
    const min = Number(wanted.minInvites || 0);
    if (!Number.isInteger(min) || min < 0 || min > 100) throw new UserError('Minimalna liczba zaproszeń: od 0 do 100.');
    if (min && config.invites.enabled === false) throw new UserError('Śledzenie zaproszeń jest wyłączone (`invites.enabled` w config.json) – giveaway nie może wymagać zaproszeń.');
    next.minInvites = min || null;
  }
  // The prizes: checked again when they changed – or when the number of winners did (places, numbered pieces).
  const winnersCount = next.winnersCount ?? gw.winnersCount;
  const before = specOf(gw);
  const spec = has('rewards') ? wanted.rewards : before;
  const changedPrizes = has('rewards') && specKey(spec) !== specKey(before);
  let picked = gw.rewards ?? null;
  let legacy = !gw.rewards && Boolean(before); // młotki / Hammer+ of a /giveaway without „nagroda”
  const asCode = has('asCode') ? Boolean(wanted.asCode) : Boolean(gw.asCode);
  if (changedPrizes || (winnersCount !== gw.winnersCount && gw.rewards) || (asCode && legacy)) {
    picked = rewardsLib.clean(spec, { winners: winnersCount, at: next.endsAt ?? gw.endsAt });
    legacy = false;
    if (picked && !profile.launcher) throw new UserError('Nagrody, które bot wydaje sam (młotki, Hammer+, rzeczy ze Sklepu), są tylko na serwerze Hammer Launchera.');
    if (picked && rewardsLib.needsShop(rewardsLib.allParts(picked)) && !hammersReady()) {
      throw new UserError('Strona Hammer Launchera jest wyłączona, a portfele i rzeczy ze Sklepu są przy niej – tych nagród nie da się teraz ustawić.');
    }
  }
  // a later end may pass the end of a limited edition that is a prize already
  if (next.endsAt > gw.endsAt && picked) rewardsLib.checkEnds(rewardsLib.allParts(picked), next.endsAt, 'giveaway losuje zwycięzców');
  const giftCode = Boolean(asCode && picked);
  if (giftCode && !gw.asCode && !hammersReady()) throw new UserError('Strona Hammer Launchera jest wyłączona, a kody-prezenty są przy niej – wyłącz „Nagroda jako kod” albo spróbuj za chwilę.');
  if (has('prize')) {
    const title = String(wanted.prize ?? '').trim() || (picked ? rewardsLib.nameOf(picked) : legacy ? prizeName({ hammers: gw.hammers, plusDays: gw.plusDays }) : '');
    if (!title) throw new UserError('Wpisz, co można wygrać – albo wybierz nagrodę z listy, wtedy nazwie się sama.');
    next.prize = truncate(title, 120);
  }

  // What changes, for the log and the answer
  const changes = [];
  const note = (what, from, to) => {
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) changes.push({ what, from: from ?? null, to: to ?? null });
  };
  for (const [key, value] of Object.entries(next)) note(key, key === 'premiumOnly' ? Boolean(gw[key]) : gw[key], value);
  const prizesBefore = gw.rewards ? rewardsLib.nameOf(gw.rewards) : prizeName({ hammers: gw.hammers, plusDays: gw.plusDays }) || null;
  if (changedPrizes) note('rewards', prizesBefore, picked ? rewardsLib.nameOf(picked) : null);
  note('asCode', Boolean(gw.asCode), giftCode);
  const ORDER = ['prize', 'endsAt', 'winnersCount', 'rewards', 'asCode', 'description', 'requiredRoleId', 'minInvites', 'premiumOnly'];
  changes.sort((a, b) => ORDER.indexOf(a.what) - ORDER.indexOf(b.what));
  if (!changes.length) return { gw, changes };

  Object.assign(gw, next);
  if (!gw.premiumOnly) delete gw.premiumOnly;
  if (!legacy) {
    if (picked) gw.rewards = picked;
    else delete gw.rewards;
    gw.hammers = null;
    gw.plusDays = null;
  }
  if (giftCode) gw.asCode = true;
  else delete gw.asCode;
  gw.editedAt = now;
  gw.editedBy = by;
  db.save();
  const msg = await fetchMessage(guild, gw);
  if (msg) await msg.edit(card(guild, gw)).catch(() => null);
  return { gw, changes };
}

// ───────────── Requirements ─────────────

/** Has this member bought something? A completed order – or the Customer role (e.g. given by hand). */
function isCustomer(member) {
  if ((db.guild(member.guild.id).orders[member.id] ?? 0) > 0) return true;
  const role = db.roleId(member.guild.id, 'customer');
  return Boolean(role && member.roles.cache.has(role));
}

/** How many valid invites this member still needs for the giveaway (0 = enough, or no min_invites). */
function invitesMissing(guildId, userId, gw) {
  if (!gw.minInvites) return 0;
  return Math.max(0, gw.minInvites - invites.counts(guildId, userId).valid);
}

/** Why this member can't enter – { reason, buttons } – or null when they can. */
function entryBlock(member, gw) {
  const guild = member.guild;
  if (gw.premiumOnly && !hasPremium(member.id)) {
    const site = siteUrl();
    if (!premiumReady()) return { reason: '⏳ Ten giveaway jest tylko dla graczy z Minecraft premium, a strona, która to sprawdza, ma teraz przerwę. Spróbuj za chwilę.', buttons: [] };
    return {
      reason:
        '🎮 Ten giveaway jest tylko dla graczy z **Minecraft premium** (kupiona gra na koncie Microsoft) – nagroda trafia na konto Minecraft.\n' +
        '**Połącz konto Minecraft ze swoim Discordem – robisz to raz:**\n' +
        `${PREMIUM_STEPS}\n` +
        '-# Bez Minecraft premium nie da się zalogować w launcherze, więc w tym giveawayu nie weźmiesz udziału. Giveawaye „dla wszystkich” nie mają tego wymogu.',
      buttons: site ? [linkBtn(`${site}/`, 'Pobierz launcher', '⬇️'), linkBtn(`${site}/profil`, 'Mój profil', '🔗')] : [],
    };
  }
  if (plusOnly(gw)) {
    const own = foreverOf(guild.id, member.id);
    if (own) {
      return {
        reason:
          `💎 Masz już **Hammer+ na zawsze**${own.nick ? ` (konto \`${own.nick}\`)` : ''} – a w tym giveawayu do wygrania jest tylko Hammer+, więc nie możesz do niego dołączyć. Ta nagroda nic by Ci nie dała.\n` +
          '-# W giveawayu, w którym są też inne nagrody (np. młotki), możesz brać udział – wygrasz wtedy resztę nagrody, bez Hammer+.',
        buttons: [],
      };
    }
  }
  if (gw.requiredRoleId && !member.roles.cache.has(gw.requiredRoleId)) {
    return { reason: `🔒 Żeby dołączyć do tego giveawayu, potrzebujesz roli <@&${gw.requiredRoleId}>.`, buttons: [] };
  }
  if (gw.buyersOnly && !isCustomer(member)) {
    const shop = db.channelId(guild.id, 'shop');
    return {
      reason: `${e(guild, 'cart')} Ten giveaway jest tylko dla klientów – potrzebujesz co najmniej jednego zrealizowanego zamówienia. Kup cokolwiek ${shop ? `na <#${shop}>` : 'w sklepie'} i możesz dołączyć!`,
      buttons: shop ? [linkBtn(channelUrl(guild.id, shop), 'Sklep', ce(guild, 'cart'))] : [],
    };
  }
  const missing = invitesMissing(guild.id, member.id, gw);
  if (missing) {
    const have = gw.minInvites - missing;
    return {
      reason:
        `📨 Żeby dołączyć do tego giveawayu, potrzebujesz co najmniej **${gw.minInvites}** ${plural(gw.minInvites, 'ważnego zaproszenia', 'ważnych zaproszeń', 'ważnych zaproszeń')} – masz **${have}**.\n` +
        `-# Zaproszone osoby liczą się, gdy się zweryfikują, i dopóki zostają na serwerze. Twoje zaproszenia pokazuje \`${slash('invites stats')}\`.`,
      buttons: [],
    };
  }
  return null;
}

/** Random winners from the entries – only people who are still on the server and still meet every requirement can win. */
async function drawWinners(guild, entries, count, exclude = [], gw = {}, { places = null } = {}) {
  const pool = entries.filter((id) => !exclude.includes(id));
  const winners = [];
  // places (picked prizes per place): members with Hammer+ forever fit only the places that give more than Hammer+.
  let room = places && gw.rewards?.places?.length && givesPlus(gw) ? places.filter((p) => !plusOnlyPlace(gw, p)).length : Infinity;
  while (pool.length && winners.length < count) {
    const id = pool.splice(crypto.randomInt(pool.length), 1)[0];
    const member = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
    if (!member || entryBlock(member, gw)) continue;
    if (room !== Infinity && foreverOf(guild.id, id)) {
      if (room <= 0) continue; // every place left gives only Hammer+ – it would give them nothing
      room -= 1;
    }
    winners.push(id);
  }
  return winners;
}

const drawing = new Set(); // giveaways whose winners are being drawn right now

/** Ends a giveaway (or rerolls it) – one draw at a time, and a normal end only once. */
async function end(guild, gw, opts = {}) {
  if (drawing.has(gw.id)) throw new UserError('Zwycięzcy tego giveawayu są właśnie losowani – spróbuj ponownie za chwilę.');
  if (!opts.reroll && gw.ended) throw new UserError(`Ten giveaway już się zakończył – użyj \`${slash('giveaway reroll')}\`, żeby wylosować nowego zwycięzcę.`);
  // (without the linked accounts every entrant would be turned away and the giveaway would end with no winner)
  if (gw.premiumOnly && !premiumReady()) throw new UserError('Ten giveaway jest tylko dla graczy z Minecraft premium, a strona, która zna połączone konta, jest teraz wyłączona – losowanie poczeka, aż wróci.');
  drawing.add(gw.id);
  try {
    return await draw(guild, gw, opts);
  } finally {
    drawing.delete(gw.id);
  }
}

/**
 * A reroll for an ended giveaway whose winners have no Minecraft premium (the owner, 22 December: they joined, won and
 * cannot take the prize): the giveaway becomes „Tylko Minecraft premium”, every winner who has not claimed and has no
 * Minecraft account linked loses the win, and one new winner is drawn for each among the members who have one.
 * → { winners (new), replaced (ids) }
 */
async function rerollPremium(guild, gw) {
  if (!profile.launcher) throw new UserError('Sprawdzanie konta Minecraft (tylko premium) działa tylko na serwerze Hammer Launchera.');
  if (!gw.ended) throw new UserError('Ten giveaway jeszcze trwa – włącz w nim „Tylko Minecraft premium” przyciskiem „Edytuj”, a przy losowaniu bot sam pominie osoby bez premium.');
  if (!premiumReady()) throw new UserError('Strona Hammer Launchera jest wyłączona, a połączone konta Minecraft są przy niej – spróbuj za chwilę.');
  const replaced = unverifiedWinners(gw);
  if (!replaced.length) throw new UserError('Każdy zwycięzca tego giveawayu, który nie odebrał jeszcze nagrody, ma połączone konto Minecraft – nie ma kogo wymieniać.');
  gw.premiumOnly = true;
  const winners = await end(guild, gw, { reroll: true, only: replaced });
  return { winners, replaced };
}

async function draw(guild, gw, { reroll = false, count = null, only = null } = {}) {
  // `only` (a reroll for the winners without Minecraft premium): just these winners are replaced, one new for each
  const replaced = reroll && Array.isArray(only) ? only.filter((id) => gw.winners.includes(id) && !gw.claims?.[id]) : null;
  const wanted = replaced ? replaced.length : (count ?? gw.winnersCount);
  const winners = await drawWinners(guild, gw.entries, wanted, reroll ? gw.winners : [], gw, { places: gw.rewards?.places?.length ? placesAhead(gw, wanted, reroll, replaced) : null });
  // A reroll replaces the winners who haven't claimed their prize yet: they are remembered as rerolled out (they can't
  // claim any more – src/features/ai/prizes.js), and stay in gw.winners so the next reroll skips them too.
  // (winners without Minecraft premium go even when nobody could be drawn for them – that prize was never theirs to take)
  if (reroll && (winners.length || replaced)) gw.rerolledOut = [...new Set([...(gw.rerolledOut ?? []), ...(replaced ?? gw.winners.filter((id) => !gw.claims?.[id]))])];
  else gw.rerolledOut ??= [];
  gw.winners = reroll ? [...new Set([...gw.winners, ...winners])] : winners;
  seat(gw, winners, reroll);
  fitForever(gw, winners);
  // When each winner was drawn – the 48 hours to claim the prize count from here (a reroll from the reroll).
  gw.wonAt = { ...(gw.wonAt ?? {}), ...Object.fromEntries(winners.map((id) => [id, Date.now()])) };
  gw.ended = true;
  if (!reroll) gw.endsAt = Math.min(gw.endsAt, Date.now());
  db.save();

  const msg = await fetchMessage(guild, gw);
  if (msg) await msg.edit(card(guild, gw)).catch(() => null);

  const c = container(winners.length ? COLORS.success : COLORS.muted);
  const rewardType = config.getType('reward');
  const tickets = db.channelId(guild.id, 'tickets');
  if (winners.length && gw.rewards) {
    c.addTextDisplayComponents(text(resultsText(guild, gw, winners, { reroll, rewardType })));
    const buttons = [];
    // Everything the bot hands out itself: one button and the nick – no ticket (src/features/giveawayprize.js).
    if (require('./ai/prizes').direct(gw)) {
      const coins = !gw.asCode && rewardsLib.onlyHammers(gw.rewards);
      buttons.push(btn(`gwc:claim:${gw.id}`, coins ? 'Odbierz młotki' : 'Odbierz nagrodę', ce(guild, coins ? 'mlotek' : 'gift'), ButtonStyle.Success));
    } else if (rewardType) buttons.push(btn(`ticket:open:${rewardType.id}`, 'Odbierz nagrodę', ce(guild, 'gift'), ButtonStyle.Success));
    else if (tickets) buttons.push(linkBtn(channelUrl(guild.id, tickets), 'Pomoc', ce(guild, 'ticket')));
    if (msg) buttons.push(linkBtn(msg.url, 'Giveaway', '🎉'));
    if (buttons.length) c.addActionRowComponents(row(...buttons));
  } else if (winners.length) {
    const hammers = hammersOf(gw);
    // The whole prize is młotki the bot pays by itself: one button and the nick – no ticket (src/features/giveawayprize.js).
    const direct = Boolean(hammers) && require('./ai/prizes').direct(gw);
    const coins = hammers ? `${e(guild, 'mlotek')} ${winners.length === 1 ? 'Zwycięzca dostaje' : 'Każdy zwycięzca dostaje'} **${hammersText(hammers)}** do wydania w Sklepie Hammer Launchera.\n` : '';
    const how = direct
      ? 'Kliknij **Odbierz młotki** i podaj swój nick Minecraft (Java Edition) – młotki trafią na konto od razu. Masz na to **48 godzin**.'
      : rewardType
        ? `Odbierz nagrodę w ciągu **48 godzin** – otwórz ticket **${rewardType.emoji ?? '🎁'} ${rewardType.label}**.${hammers ? ' Podasz tam nick Minecraft, a młotki trafią na konto od razu.' : ''}`
        : 'Skontaktuj się z zespołem, żeby odebrać nagrodę.';
    c.addTextDisplayComponents(
      text(
        `## ${e(guild, 'trophy')} ${reroll ? (winners.length === 1 ? 'Nowy zwycięzca' : 'Nowi zwycięzcy') : 'Gratulacje'}!\n${winners.map((id) => `<@${id}>`).join(', ')} ${winners.length === 1 ? 'wygrywa' : 'wygrywają'} **${gw.prize}**! 🎉\n` +
          coins +
          how,
      ),
    );
    const buttons = [];
    if (direct) buttons.push(btn(`gwc:claim:${gw.id}`, 'Odbierz młotki', ce(guild, 'mlotek'), ButtonStyle.Success));
    else if (rewardType) buttons.push(btn(`ticket:open:${rewardType.id}`, 'Odbierz nagrodę', ce(guild, 'gift'), ButtonStyle.Success));
    else if (tickets) buttons.push(linkBtn(channelUrl(guild.id, tickets), 'Pomoc', ce(guild, 'ticket')));
    if (msg) buttons.push(linkBtn(msg.url, 'Giveaway', '🎉'));
    if (buttons.length) c.addActionRowComponents(row(...buttons));
  } else {
    c.addTextDisplayComponents(
      text(
        replaced
          ? `### 😢 Giveaway **${gw.prize}**: wśród uczestników nie ma już nikogo z połączonym kontem Minecraft premium – nie udało się wylosować nowych zwycięzców.`
          : `### 😢 Giveaway z nagrodą **${gw.prize}** zakończył się bez ważnych zgłoszeń.`,
      ),
    );
  }
  if (replaced?.length) {
    c.addTextDisplayComponents(
      text(
        truncate(
          `-# 🎮 Ten giveaway jest tylko dla graczy z **Minecraft premium** (konto Minecraft połączone z Discordem). ${replaced.map((id) => `<@${id}>`).join(', ')} – bez połączonego konta nagrody nie da się odebrać, więc ${replaced.length === 1 ? 'losujemy za tę osobę' : 'losujemy za te osoby'} jeszcze raz.`,
          900,
        ),
      ),
    );
  }
  await sendToChannel(guild, gw.channelId, v2(c, { mentions: { users: winners } }));
  return winners;
}

/**
 * The winners' card of a giveaway with picked prizes: who won, what each gets (by place: one line a winner; the same
 * for all: one line), and how to claim.
 */
function resultsText(guild, gw, winners, { reroll, rewardType }) {
  const prizesLib = require('./ai/prizes');
  // The place's prize as listed; a winner with Hammer+ forever gets it without the Hammer+ – a note under the list says so.
  const label = (id) => placeRewards(gw, id).map(rewardsLib.partLabel).join(' · ') || 'nagrodę wyda zespół';
  const skipped = winners.filter((id) => plusSkipped(gw, id));
  const places = gw.rewards.places?.length ?? 0;
  let who;
  if (places) {
    const own = winners.filter((id) => placeOf(gw, id) <= places).sort((a, b) => placeOf(gw, a) - placeOf(gw, b));
    const rest = winners.filter((id) => placeOf(gw, id) > places);
    who = own.map((id) => truncate(`${rewardsLib.medal(placeOf(gw, id))} **${placeOf(gw, id)}. miejsce:** <@${id}> – ${label(id)}`, 250));
    if (rest.length) who.push(truncate(`${rewardsLib.medal(null)} **${rest.length === 1 ? 'Pozostały' : 'Pozostali'}:** ${rest.map((id) => `<@${id}>`).join(', ')} – ${label(rest[0])}`, 900));
  } else {
    who = [truncate(`${rewardsLib.medal(null)} ${winners.length === 1 ? 'Zwycięzca dostaje' : 'Każdy zwycięzca dostaje'}: **${label(winners[0])}**`, 600)];
  }
  const coins = rewardsLib.onlyHammers(gw.rewards);
  const how = gw.asCode && prizesLib.direct(gw)
    ? 'Kliknij **Odbierz nagrodę** – dostaniesz **kod-prezent** (na ekranie i w wiadomości prywatnej) i wpiszesz go w Hammer Launcherze: **Skórka → „Mam kod”**. Nick nie jest potrzebny. Masz na to **48 godzin**.'
    : prizesLib.direct(gw)
    ? `Kliknij **${coins ? 'Odbierz młotki' : 'Odbierz nagrodę'}** i podaj swój nick Minecraft (Java Edition) – bot od razu wyda ${coins ? 'młotki' : 'nagrodę'} na to konto. Masz na to **48 godzin**.`
    : rewardType
      ? `Odbierz nagrodę w ciągu **48 godzin** – otwórz ticket **${rewardType.emoji ?? '🎁'} ${rewardType.label}** i podaj tam nick Minecraft.`
      : 'Skontaktuj się z zespołem, żeby odebrać nagrodę.';
  const head = `## ${e(guild, 'trophy')} ${reroll ? (winners.length === 1 ? 'Nowy zwycięzca' : 'Nowi zwycięzcy') : 'Gratulacje'}!\n${winners.map((id) => `<@${id}>`).join(', ')} ${winners.length === 1 ? 'wygrywa' : 'wygrywają'} **${gw.prize}**! 🎉`;
  if (skipped.length) {
    who.push(truncate(`-# 💎 ${skipped.map((id) => `<@${id}>`).join(', ')} ${skipped.length === 1 ? 'ma' : 'mają'} już Hammer+ na zawsze – ${skipped.length === 1 ? 'dostaje' : 'dostają'} resztę nagrody, bez Hammer+.`, 600));
  }
  return truncate(mlotki(guild, `${head}\n${who.join('\n')}\n${how}`), 3800);
}

async function toggleEntry(interaction) {
  const id = interaction.customId.split(':')[2];
  const gw = db.guild(interaction.guild.id).giveaways[id];
  const say = (color, msg, buttons = []) =>
    interaction.reply({ embeds: [embed(color).setDescription(msg)], components: buttons.length ? [row(...buttons)] : [], flags: MessageFlags.Ephemeral });
  if (!gw || gw.ended || Date.now() >= gw.endsAt) return say(COLORS.muted, '⌛ Ten giveaway już się zakończył.');
  // Leaving always works – even when a requirement isn't met any more (e.g. invites dropped).
  if (gw.entries.includes(interaction.user.id)) {
    gw.entries = gw.entries.filter((x) => x !== interaction.user.id);
    db.save();
    scheduleEdit(interaction.guild, gw);
    return say(COLORS.muted, `👋 Wypisano Cię z giveawayu z nagrodą **${gw.prize}**. Kliknij **Dołącz** jeszcze raz, jeśli zmienisz zdanie.`);
  }
  const blocked = entryBlock(interaction.member, gw);
  if (blocked) return say(COLORS.warning, blocked.reason, blocked.buttons);
  gw.entries.push(interaction.user.id);
  db.save();
  scheduleEdit(interaction.guild, gw);
  // Hammer+ beside other prizes: a member with Hammer+ forever may enter – and is told the Hammer+ part is not theirs.
  const forever = givesPlus(gw) ? foreverOf(interaction.guild.id, interaction.user.id) : null;
  const note = forever ? '\n-# 💎 Masz już Hammer+ na zawsze – jeśli wygrasz, dostaniesz resztę nagrody (np. młotki), bez Hammer+.' : '';
  return say(COLORS.success, `🎉 Bierzesz udział! Powodzenia w walce o **${gw.prize}** – zwycięzcy zostaną wylosowani ${ts(gw.endsAt, 'R')}.${note}\n-# Kliknij **Dołącz** jeszcze raz, żeby się wypisać.`);
}

async function tick(client) {
  const now = Date.now();
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild || guild.available === false) continue;
    for (const gw of all(guildId)) {
      if (gw.ended || gw.endsAt > now) continue;
      // a premium-only draw needs the linked accounts: while the website's data is away the draw waits (a minute at a time)
      if (gw.premiumOnly && !premiumReady()) continue;
      await end(guild, gw).catch((err) => console.error(`[giveaway] Nie udało się zakończyć ${gw.id}:`, err.message));
    }
  }
}

function find(guildId, query) {
  const q = String(query ?? '').trim();
  const list = all(guildId);
  return list.find((g) => g.id === q || g.messageId === q) ?? list.find((g) => g.prize.toLowerCase() === q.toLowerCase()) ?? null;
}

/**
 * The giveaway to end or reroll, checked for what is asked of it – /giveaway, the admin panel and Hammer AI share it.
 * hint: what a missing one adds (the slash command points to its suggestion list).
 */
function pick(guildId, query, { reroll = false, hint = '' } = {}) {
  const gw = find(guildId, query);
  if (!gw) throw new UserError(`Nie ma takiego giveawayu.${hint ? ` ${hint}` : ''}`);
  if (!reroll && gw.ended) throw new UserError(`Ten giveaway już się zakończył – użyj \`${slash('giveaway reroll')}\`, żeby wylosować nowego zwycięzcę.`);
  if (reroll && !gw.ended) throw new UserError('Ten giveaway wciąż trwa – najpierw go zakończ.');
  return gw;
}

/** "Hammer+ 30 dni + 500 młotków" – the prize's name when nobody typed one (the panel, Hammer AI). */
function prizeName({ hammers = null, plusDays = null, rewards = null } = {}) {
  if (rewardsLib.hasAny(rewards)) return rewardsLib.nameOf(rewards);
  const parts = [];
  if (Number.isInteger(plusDays) && plusDays >= 0) parts.push(plusDays === 0 ? 'Hammer+ na zawsze' : `Hammer+ ${plusDays} ${plural(plusDays, 'dzień', 'dni', 'dni')}`);
  if (hammers) parts.push(hammersText(hammers));
  return parts.join(' + ');
}

/** Names for the panel: who is on the server by their server name, who left by their Discord name – else nothing. */
async function namesOf(guild, ids) {
  const missing = ids.filter((id) => !guild.members.cache.get(id)).slice(0, 30);
  await Promise.all(missing.map((id) => guild.members.fetch(id).catch(() => null)));
  return new Map(ids.map((id) => [id, guild.members.cache.get(id)?.displayName ?? guild.members.cache.get(id)?.user?.username ?? guild.client?.users?.cache?.get?.(id)?.username ?? null]));
}

/**
 * The running giveaways and the newest ended ones, as the admin panel and Hammer AI show them: entries, winners (who
 * was rerolled out, who claimed what) and where the card is.
 */
async function overview(guild, { limit = 12 } = {}) {
  const { running, ended } = inOrder(guild);
  const shown = [...running, ...ended.slice(0, limit)];
  const names = await namesOf(guild, [...new Set(shown.flatMap((g) => g.winners))]);
  return shown.map((gw) => overviewRow(guild, gw, names));
}

/** Every giveaway of the server: the running ones (the soonest end first), the ended ones (the newest end first). */
function inOrder(guild) {
  const list = all(guild.id).sort((a, b) => b.createdAt - a.createdAt);
  return { running: list.filter((g) => !g.ended).sort((a, b) => a.endsAt - b.endsAt), ended: list.filter((g) => g.ended).sort((a, b) => b.endsAt - a.endsAt) };
}

/**
 * The panel's „Giveawaye na Discordzie” a page at a time – the running ones first, then every ended one, so a giveaway
 * of years ago can be found too. q (src/web/paging.js) looks in the prize, the description, the channel, the winners
 * (their names and ids) and the Minecraft nicks their claims named. → { items, total, page, pages, limit, q }
 */
async function overviewPage(guild, { q = '', page = 1, limit = 10 } = {}) {
  const paging = require('../web/paging');
  const { running, ended } = inOrder(guild);
  const ordered = [...running, ...ended];
  // (the winners' names only when there is something to look for – namesOf asks Discord for at most 30 at a time)
  const known = q ? await namesOf(guild, [...new Set(ordered.flatMap((g) => g.winners))]) : null;
  const text = (gw) => [gw.prize, gw.description, guild.channels.cache.get(gw.channelId)?.name, gw.id, gw.winners, gw.winners.map((id) => known?.get(id)), Object.values(gw.claims ?? {}).map((c) => c?.nick)];
  const out = paging.pageOf(ordered, { q, page, limit }, { text });
  const names = await namesOf(guild, [...new Set(out.items.flatMap((g) => g.winners))]);
  return { ...out, items: out.items.map((gw) => overviewRow(guild, gw, names)) };
}

/** One giveaway as the panel and Hammer AI show it (names: winner id → their name on the server). */
function overviewRow(guild, gw, names) {
  const prizes = require('./ai/prizes');
  return {
    id: gw.id,
    prize: gw.prize,
    description: gw.description ?? null,
    ended: Boolean(gw.ended),
    endsAt: gw.endsAt,
    createdAt: gw.createdAt,
    channelId: gw.channelId,
    channel: guild.channels.cache.get(gw.channelId)?.name ?? null,
    url: gw.messageId ? `https://discord.com/channels/${guild.id}/${gw.channelId}/${gw.messageId}` : null,
    entries: gw.entries.length,
    winnersCount: gw.winnersCount,
    hammers: hammersOf(gw) || null,
    plusDays: Number.isInteger(gw.plusDays) ? gw.plusDays : null,
    paysHammers: paysHammers(gw),
    asCode: Boolean(gw.asCode),
    rewards: gw.rewards ? rewardsLib.lines(gw.rewards, gw.winnersCount).map((l) => ({ label: l.label, place: l.place, parts: l.parts.map(rewardsLib.partLabel) })) : null,
    requiredRole: gw.requiredRoleId ? (guild.roles.cache.get(gw.requiredRoleId)?.name ?? 'usunięta rola') : null,
    requiredRoleId: gw.requiredRoleId ?? null,
    minInvites: gw.minInvites ?? null,
    premiumOnly: Boolean(gw.premiumOnly),
    // an ended one: winners who have not claimed and have no Minecraft account linked – „Losuj za osoby bez premium”
    noPremium: gw.ended ? unverifiedWinners(gw).length : 0,
    // the panel's „Edytuj” fills its prize picker with these – only while it runs
    spec: gw.ended ? null : specOf(gw),
    editedAt: gw.editedAt ?? null,
    winners: gw.winners.map((id) => {
      const claim = gw.claims?.[id] ?? null;
      return {
        id,
        name: names.get(id) ?? null,
        place: gw.rewards ? placeOf(gw, id) : null,
        out: prizes.winnerState(gw, id) === 'rerolled',
        premium: premiumReady() ? hasPremium(id) : null,
        deadline: prizes.claimDeadline(gw, id),
        claim: claim && {
          status: claim.status, at: claim.at, hammers: claim.hammers ?? null, nick: claim.nick ?? null, days: claim.days ?? null, code: Boolean(claim.codeId), rest: claim.rest ?? null, reason: claim.reason ?? null, route: claim.route ?? 'ticket',
          parts: claim.parts ? Object.values(claim.parts).map((p) => ({ name: p.name, status: p.status, ...(p.reason && { reason: p.reason }) })) : null,
          // „Nagroda jako kod”: the winner's gift code – entered yet, and on which account
          gift: claim.giftId ? require('../web/giftcodes').usedBy(claim.giftId) : null,
        },
      };
    }),
  };
}

function autocomplete(interaction, { active = null } = {}) {
  const q = interaction.options.getFocused().toLowerCase();
  const list = all(interaction.guild.id)
    .filter((g) => active === null || g.ended !== active)
    .filter((g) => !q || g.prize.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 25);
  return interaction.respond(list.map((g) => ({ name: truncate(`${g.ended ? '✅' : '🎉'} ${g.prize} · ${count(g.entries.length, 'uczestnik', 'uczestników', 'uczestników')}`, 100), value: g.id })));
}

module.exports = { all, card, start, edit, specOf, end, toggleEntry, tick, find, pick, prizeName, overview, overviewPage, autocomplete, drawWinners, rerollPremium, hasPremium, premiumAccounts, premiumReady, unverifiedWinners, PREMIUM_STEPS, siteUrl, current, hammersOf, hammersText, hammersReady, paysHammers, placeOf, rewardsFor, placeRewards, plusSkipped, plusOnly, givesPlus, foreverOf, numberPl, MAX_HAMMERS };
