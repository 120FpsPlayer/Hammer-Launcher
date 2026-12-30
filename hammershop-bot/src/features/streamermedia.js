'use strict';

/**
 * Streamer = Media (the owner, 30 December: „żeby media i streamer były jedną rangą … i żeby streamerzy automatycznie też
 * dostali te swoje … żebyś ty to automatycznie załatwił … media to też streamer, a streamer to też media … daj po prostu
 * kategorię Media”). Three things, all by themselves after a start (src/features/layoutsync.js calls merge first, then
 * link) and again every two hours for whoever could not be done yet:
 *
 *   mergeRole      a server built before has 🎥 Streamer and 🎬 Media: whoever has 🎥 Streamer gets the one role
 *                  🎬 Streamer / Media, and only when everybody has it the old role goes
 *   mergeCategory  🎬 MEDIA and 🎥 STREAMERZY become one category: #zostań-media, the forum streamerzy, #filmy-media, the
 *                  streamers' own channels. #o-streamerach goes (its text is on #zostań-media now) – unless a person
 *                  wrote on it
 *   link           every streamer from the panel's „Partnerzy i streamerzy” becomes a creator in /admin → „Media”, with the
 *                  accounts from their card (Twitch, YouTube, Kick, TikTok), so the bot finds their films and streams and
 *                  the monthly reward counts for them. For that it has to know who they are on Discord (p.member):
 *                    · chosen in the panel, or
 *                    · found among the people who ALREADY hold the role the team gave them: a creator with the same
 *                      account, the person who made the invite to the streamer's server, or the same name
 *                  Nobody without the role is ever picked by a name – anybody can call themselves like a streamer. For
 *                  them the panel shows who it probably is, and the team clicks.
 *
 *   p.member       the streamer's Discord account (a partner of the kind „streamer”)
 *   p.memberOff    true: taken out of Media by hand – not put back by itself
 *   p.memberFrom   the accounts the creator got from the card, so a changed card changes only those
 *   creator.auto   the streamer's id: the creator was made here; nobody changed them in „Media” since
 *   creator.gave   true: they got the role from here
 *   media.since    { user: ms } – who came over from 🎥 Streamer, and when (no reminder for the month they came in)
 */

const db = require('../lib/db');

const ROLE = 'media';
const OLD_ROLE = 'streamer';
const CATEGORY = 'catMedia';
const OLD_CATEGORY = 'catStreamers';
const OLD_INFO = 'streamers'; // #🎬 o-streamerach
const REASON = 'Streamer i Media to jedna ranga i jedna kategoria';

const media = () => require('./media');
const partners = () => require('./partners');
const problem = (status, message) => Object.assign(new Error(message), { status });
const warn = (what) => (err) => (console.warn(`🎬 Streamer / Media – ${what}:`, err?.message ?? err), false);
const at = (c) => c.rawPosition ?? c.position ?? 0;

// ───────────── One role ─────────────

/** → 'done' (one role now) | 'later' (something did not work – the next round tries again) | null (this server has none of it). */
async function mergeRole(guild, { now = Date.now() } = {}) {
  const def = require('../builder/layout').ROLES.find((r) => r.key === ROLE);
  const build = db.build(guild.id);
  if (!build || !def?.was) return null;
  const role = await require('./partnerrole').role(guild, ROLE);
  if (!role) return 'later';
  const old = def.was.flatMap((n) => [n, n.replace(/^\S+\s+/, '')]);
  if (old.includes(role.name)) {
    const icons = !/^\p{Extended_Pictographic}/u.test(role.name); // (with role icons the emoji is the icon, not a part of the name)
    if (!(await role.edit({ name: icons ? def.name.replace(/^\S+\s+/, '') : def.name, reason: REASON }).then(() => true, warn('nazwa rangi')))) return 'later';
  }
  const g = db.guild(guild.id);
  const oldId = build.roles?.[OLD_ROLE] ?? g.streamerRoleId ?? null;
  if (!oldId) return 'done';
  const from = guild.roles.cache.get(oldId) ?? null; // (Discord sends every role at the start)
  if (from) {
    if (!(await guild.members.fetch().then(() => true, warn('lista członków')))) return 'later';
    const holders = [...guild.members.cache.values()].filter((m) => m.roles?.cache?.has(from.id));
    const since = ((g.media ??= {}).since ??= {});
    let left = 0;
    for (const m of holders) {
      if (!m.roles.cache.has(role.id) && !(await m.roles.add(role.id, REASON).then(() => true, warn(`ranga dla ${m.id}`)))) {
        left += 1;
        continue;
      }
      since[m.id] ??= now;
    }
    db.save();
    if (left) return 'later';
    // A channel somebody opened for 🎥 Streamer by hand stays open for the same people.
    for (const c of guild.channels.cache.values()) {
      const given = c.permissionOverwrites?.cache?.get?.(from.id);
      if (!given || c.permissionOverwrites.cache.has(role.id)) continue;
      const perms = Object.fromEntries([...given.allow.toArray().map((p) => [p, true]), ...given.deny.toArray().map((p) => [p, false])]);
      if (!(await c.permissionOverwrites.edit(role.id, perms, { reason: REASON }).then(() => true, warn(`uprawnienia na ${c.name}`)))) return 'later';
    }
    if (!(await from.delete(REASON).then(() => true, (err) => err?.code === 10011 || warn('stara ranga 🎥 Streamer')(err)))) return 'later';
  }
  delete g.streamerRoleId;
  const after = db.build(guild.id);
  const { [OLD_ROLE]: _gone, ...roles } = after.roles ?? {};
  db.setBuild(guild.id, { ...after, roles });
  return 'done';
}

// ───────────── One category ─────────────

/** Did a person write on the channel? true | false | undefined (Discord did not answer). */
const peopleWrote = (guild, channel) => channel.messages.fetch({ limit: 100 }).then((all) => all.some((m) => m.author?.id !== guild.client.user.id && !m.system), () => undefined);

/** 🎬 MEDIA made when missing, everything of 🎥 STREAMERZY moved into it, in order – once per server. → 'done' | 'later' | null */
async function mergeCategory(guild) {
  const layout = require('../builder/layout').CATEGORIES.find((c) => c.key === CATEGORY);
  const build = db.build(guild.id);
  if (!layout || !build) return null;
  if (build.mediaMerged) return 'done';
  const inside = (id) => (id ? [...guild.channels.cache.values()].filter((c) => c.parentId === id && !c.isThread?.()).sort((a, b) => at(a) - at(b)) : []);
  const { id } = await partners().ensureCategory(guild, CATEGORY);
  const known = () => db.build(guild.id).channels ?? {};
  const place = (key) => guild.channels.cache.get(known()[key] ?? '');
  const oldId = build.categories?.[OLD_CATEGORY] ?? null;

  // #o-streamerach: the bot's card only → gone; something a person wrote stays, in the new category
  const info = place(OLD_INFO);
  let kept = null;
  if (info) {
    const people = await peopleWrote(guild, info);
    if (people === undefined) return 'later';
    if (people) kept = info;
    else if (!(await info.delete(REASON).then(() => true, (err) => err?.code === 10003 || warn('kanał o-streamerach')(err)))) return 'later';
  }

  const own = layout.channels.map((c) => place(c.key)).filter(Boolean);
  const from = inside(oldId).filter((c) => c.id !== info?.id || kept);
  const moving = [...new Set([...own, ...from])].filter((c) => c.parentId !== id);
  for (const c of moving) await c.setParent(id, { lockPermissions: false, reason: REASON }); // (who may read and write there stays as it is)
  const order = [...new Set([...own, ...inside(id).filter((c) => c.id !== kept?.id), ...(kept ? [kept] : [])])];
  if (moving.length) await guild.channels.setPositions(order.map((c, position) => ({ channel: c.id, position, parent: id })));

  const category = guild.channels.cache.get(oldId ?? '');
  if (category && !inside(oldId).length) {
    if (!(await category.delete(REASON).then(() => true, (err) => err?.code === 10003 || warn('stara kategoria 🎥 STREAMERZY')(err)))) return 'later';
  }
  const now = db.build(guild.id);
  const { [OLD_CATEGORY]: _category, ...categories } = now.categories ?? {};
  const { [OLD_INFO]: _channel, ...channels } = now.channels ?? {};
  const { [OLD_INFO]: _posts, ...posts } = now.posts ?? {};
  db.setBuild(guild.id, { ...now, categories, channels, posts, mediaMerged: true });
  if (kept) {
    const { sendLog } = require('../lib/utils');
    await sendLog(guild, { content: `🎬 Streamerzy i Media są teraz w jednej kategorii. Kanał <#${kept.id}> został, bo ktoś na nim pisał – jego treść jest już na #zostań-media, więc usuń go, gdy nie jest potrzebny.`, allowedMentions: { parse: [] } }).catch(() => null);
  }
  return 'done';
}

/** Both, on every server (layoutsync.js at the start; the two-hour round for what did not work). → servers where both are done. */
async function mergeAll(client) {
  const busy = require('../builder/session').running;
  let done = 0;
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    if (guild.available === false || !db.build(guild.id) || busy.has(guild.id)) continue;
    const role = await mergeRole(guild).catch(warn('ranga'));
    const category = await mergeCategory(guild).catch(warn('kategoria')); // (no permission right now: tried again)
    if (role === 'done' && category === 'done') done += 1;
  }
  return done;
}

// ───────────── Every streamer in „Media” ─────────────

const squeeze = (s) => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The accounts on a streamer's card the way „Media” writes them: { twitch: 'nick', … }. */
function accountsOf(p) {
  const out = {};
  for (const l of require('./streamers').links(p.streamer)) {
    const nick = media().cleanNick(l.url);
    if (nick) out[l.platform] = nick;
  }
  return out;
}
/** What the streamer is called – the card's name and the names of the channels. */
const namesOf = (p) => [...new Set([p.name, ...Object.values(accountsOf(p)).filter((n) => !/^UC[\w-]{22}$/.test(n))].map(squeeze))].filter((n) => n.length >= 3);
const namesOfMember = (m) => [...new Set([m.nickname, m.displayName, m.user?.globalName, m.user?.username].map(squeeze))].filter((n) => n.length >= 3);
/** 3: the same name, 2: one is inside the other and most of it, 0: neither. */
function alike(a, b) {
  let best = 0;
  for (const x of a) {
    for (const y of b) {
      if (x === y) return 3;
      const [short, long] = x.length < y.length ? [x, y] : [y, x];
      if (short.length >= 4 && short.length / long.length >= 0.5 && long.includes(short)) best = 2;
    }
  }
  return best;
}

const streamersOf = (guildId) => partners().list(guildId).filter((p) => partners().isStreamer(p));
const holdersOf = (guild) => {
  const roleId = db.roleId(guild.id, ROLE);
  return roleId ? [...guild.members.cache.values()].filter((m) => !m.user?.bot && m.roles?.cache?.has(roleId)) : [];
};
/** Discord accounts that are some streamer's already. */
const takenOf = (guildId, except = null) => new Set(streamersOf(guildId).filter((p) => p !== except && p.member).map((p) => p.member));

/** Who made the invite to the streamer's own server – usually the streamer. */
const inviterOf = async (guild, p) => (p.discord?.code ? guild.client.fetchInvite?.(p.discord.code).then((i) => i?.inviter?.id ?? i?.inviterId ?? null, () => null) : null);

/** The one person who is surely this streamer, among those the team gave the role to → a user id | null. */
async function find(guild, p) {
  const taken = takenOf(guild.id, p);
  const accounts = Object.entries(accountsOf(p));
  const same = Object.values(db.guild(guild.id).media?.creators ?? {}).filter((c) => !taken.has(c.id) && accounts.some(([k, nick]) => c.accounts?.[k] === nick));
  if (same.length === 1) return same[0].id;
  const holders = holdersOf(guild).filter((m) => !taken.has(m.id));
  const inviter = await inviterOf(guild, p);
  if (inviter && holders.some((m) => m.id === inviter)) return inviter;
  for (const score of [3, 2]) {
    const hits = holders.filter((m) => alike(namesOf(p), namesOfMember(m)) >= score);
    if (hits.length === 1) {
      // …and not another streamer's name just as well
      const others = streamersOf(guild.id).filter((x) => x !== p && !x.member && alike(namesOf(x), namesOfMember(hits[0])) >= score);
      return others.length ? null : hits[0].id;
    }
    if (hits.length) return null;
  }
  return null;
}

/** For the panel: up to three people it may be, the likeliest first – the team clicks. */
function guesses(guild, p) {
  const taken = takenOf(guild.id, p);
  const roleId = db.roleId(guild.id, ROLE);
  const creators = db.guild(guild.id).media?.creators ?? {};
  const names = namesOf(p);
  const scored = [...guild.members.cache.values()]
    .filter((m) => !m.user?.bot && !taken.has(m.id))
    .map((m) => {
      const role = Boolean(roleId && m.roles?.cache?.has(roleId));
      const name = alike(names, namesOfMember(m));
      return { m, score: name * 2 + (role && name ? 1 : 0), left: role && !creators[m.id] };
    });
  const named = scored.filter((x) => x.score).sort((a, b) => b.score - a.score);
  const left = scored.filter((x) => x.left && !x.score); // has the role and nobody knows whose card is theirs
  return [...named, ...(left.length <= 3 ? left : [])].slice(0, 3).map(({ m }) => person(guild, m.id));
}
function person(guild, id) {
  const m = guild.members.cache.get(id);
  return { id, name: m?.displayName ?? m?.user?.globalName ?? m?.user?.username ?? null, username: m?.user?.username ?? null, avatar: m?.user?.displayAvatarURL?.({ size: 64 }) ?? null, onServer: Boolean(m) };
}

/** The Minecraft nick they linked on their website profile – when there is exactly one. */
function minecraftOf(id) {
  try {
    const all = require('../web/profiles').accountsOf(id);
    return all.length === 1 ? all[0].name ?? null : null;
  } catch {
    return null; // (the website's data is not read yet)
  }
}

/**
 * The streamer's Discord account is known: they are in „Media” with the accounts from their card, and have the role.
 * An entry the team made keeps what it says; the card only adds what is missing and changes what came from it.
 * → { added, changed, role }
 */
async function enter(guild, p, { by = null, now = Date.now() } = {}) {
  const s = media().stateOf(guild.id);
  const accounts = accountsOf(p);
  const was = p.memberFrom ?? {};
  let c = s.creators[p.member];
  const added = !c;
  const before = JSON.stringify(c?.accounts ?? {});
  if (!c) c = s.creators[p.member] = { id: p.member, mc: minecraftOf(p.member), accounts: {}, note: null, addedAt: now, addedBy: by, updatedAt: now, auto: p.id };
  for (const key of new Set([...Object.keys(was), ...Object.keys(accounts)])) {
    if (c.accounts[key] ? c.accounts[key] !== was[key] : was[key] && was[key] === accounts[key]) continue; // typed – or taken off – by the team
    if (accounts[key]) c.accounts[key] = accounts[key];
    else delete c.accounts[key];
  }
  const changed = JSON.stringify(c.accounts) !== before;
  if (changed && !added) c.updatedAt = now;
  p.memberFrom = accounts;
  delete p.memberOff;
  let role = null;
  if (added) {
    role = await media().giveRole(guild, c.id, true);
    if (role === 'given') c.gave = true;
  }
  db.save();
  return { added, changed, role };
}

/** The streamer left the list, or the wrong person was linked: an entry nobody touched since goes with its role. → { removed, role } */
async function leave(guild, p, { ended = false } = {}) {
  const id = p.member;
  const s = media().stateOf(guild.id);
  const c = id ? s.creators[id] : null;
  delete p.member;
  delete p.memberFrom;
  let out = { removed: false, role: null };
  if (c?.auto === p.id) {
    delete s.creators[id];
    out = { removed: true, role: ended || c.gave ? await media().giveRole(guild, id, false) : null };
  }
  db.save();
  return out;
}

/**
 * The panel says who the streamer is on Discord (null: nobody / not known) → { role, name } | null.
 * Throws a 4xx with a Polish message.
 */
async function setMember(guild, p, value, { by = null, now = Date.now() } = {}) {
  const id = String(value ?? '').trim() || null;
  if (!partners().isStreamer(p)) throw problem(400, 'Konto Discord wybiera się tylko przy streamerze.');
  if (id === (p.member ?? null) && !(id && p.memberOff)) return null;
  if (id) {
    if (!/^\d{17,20}$/.test(id)) throw problem(400, 'Wybierz konto Discord z listy.');
    if (!(await guild.members.fetch(id).catch(() => null))) throw problem(404, 'Tej osoby nie ma na naszym serwerze Discord – niech najpierw dołączy.');
    const other = streamersOf(guild.id).find((x) => x !== p && x.member === id);
    if (other) throw problem(409, `To konto Discord ma już streamer „${other.name}”.`);
  }
  if (p.member && p.member !== id) await leave(guild, p);
  if (!id) {
    p.memberOff = true; // chosen by hand: nobody – the bot does not look for them again
    db.save();
    return { role: null, name: null };
  }
  p.member = id;
  const { role } = await enter(guild, p, { by, now });
  return { role, name: person(guild, id).name };
}

/**
 * Everybody on the streamers' list into „Media”. Those whose Discord account is not known yet are looked for among the
 * holders of the role; whoever is not found is told to the team once. → { added: [p], unknown: [p] }
 */
async function link(guild, { now = Date.now(), tell = true } = {}) {
  const list = streamersOf(guild.id);
  const out = { added: [], unknown: [] };
  if (!list.length || !db.build(guild.id)) return out;
  if (list.some((p) => !p.member && !p.memberOff) && guild.members.cache.size < (guild.memberCount ?? 0)) await guild.members.fetch().catch(() => null);
  for (const p of list) {
    if (p.memberOff) continue;
    p.member ??= (await find(guild, p)) ?? undefined;
    if (!p.member) {
      delete p.member;
      out.unknown.push(p);
      continue;
    }
    const r = await enter(guild, p, { now });
    if (r.added) out.added.push(p);
  }
  const asked = out.unknown.filter((p) => !p.memberAsked);
  if (tell && (out.added.length || asked.length)) {
    const { escapeMarkdown } = require('discord.js');
    const name = (p) => `**${escapeMarkdown(p.name)}**`;
    const lines = [];
    if (out.added.length) lines.push(`🎬 Streamerzy, których bot sam dopisał do Media: ${out.added.map((p) => `<@${p.member}> (${name(p)})`).join(', ')}. Ich filmy i streamy liczą się teraz do nagrody.`);
    if (asked.length) lines.push(`❔ Nie wiem, kto na Discordzie to: ${asked.map(name).join(', ')}. Wybierz konto w /admin → Discord → „Media” – jedno kliknięcie, resztę bot zrobi sam.`);
    const { sendLog } = require('../lib/utils');
    await sendLog(guild, { content: lines.join('\n').slice(0, 1900), allowedMentions: { parse: [] } }).catch(() => null);
    for (const p of asked) p.memberAsked = now;
  }
  db.save();
  return out;
}

async function linkAll(client) {
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    if (guild.available === false || !db.guild(guild.id).partners?.length || require('../builder/session').running.has(guild.id)) continue;
    await link(guild).catch(warn('streamerzy do Media'));
  }
}

/** For „Media”: streamers whose Discord account nobody knows yet, with who it probably is. */
const unknown = (guild) => streamersOf(guild.id).filter((p) => !p.member && !p.memberOff).map((p) => ({ id: p.id, name: p.name, guesses: guesses(guild, p) }));
/** The streamer whose Discord account this is, or null. */
const streamerOf = (guildId, userId) => streamersOf(guildId).find((p) => p.member === userId) ?? null;

module.exports = { mergeRole, mergeCategory, mergeAll, link, linkAll, find, guesses, person, enter, leave, setMember, unknown, streamerOf, accountsOf, alike };
