'use strict';

/**
 * 🎬 Kody twórców / streamerów (Hammer Launcher's site – the panel's „Kody” tab, src/web/codes.js): the bot's side.
 *
 *   search      the panel picks the creator's Discord account by nick: members of the server whose name, nick or
 *               username matches (Discord's member search + what the bot already knows)
 *   resolve     a nick (or an ID) typed without picking → the one member it means
 *   details     a DM to the creator with everything about the code: the code, the discount, which plans, the limit and
 *               how much of it is left, until when, how viewers use it (the link that fills it in) – sent when the code
 *               is made, when it changes and when the panel asks again
 *   purchase    a DM after each Hammer+ bought with the code: which purchase it is and how many are left – never who
 *               bought (the buyer's account stays between them and the shop)
 *
 * Every DM answers true (delivered) / false (closed DMs, not on the server) – the panel and the log line say which.
 */

const config = require('../lib/config');
const { COLORS } = require('../lib/theme');
const { truncate, ts } = require('../lib/utils');
const { container, text, divider, header, linkBtn, row, v2 } = require('../lib/v2');

const ID = /^\d{17,20}$/;
const MAX_HITS = 8;

const names = (m) => [m.displayName, m.nickname, m.user?.globalName, m.user?.username].filter(Boolean).map((n) => String(n).toLowerCase());
const hit = (m) => ({ id: m.id, name: m.displayName ?? m.user?.globalName ?? m.user?.username ?? m.id, username: m.user?.username ?? null, avatar: m.displayAvatarURL?.({ size: 64 }) ?? m.user?.displayAvatarURL?.({ size: 64 }) ?? null });
/** "@Nick", "<@123>", " nick " → "Nick" / "123". */
const bare = (value) => String(value ?? '').trim().replace(/^<@!?(\d{17,20})>$/, '$1').replace(/^@/, '').trim();

/** Members of the server for the panel's picker: [{ id, name, username, avatar }] – the closest first, never bots. */
async function search(guild, query, limit = MAX_HITS) {
  const q = bare(query);
  if (!guild || q.length < 2) return [];
  if (ID.test(q)) {
    const m = await guild.members.fetch(q).catch(() => null);
    return m && !m.user?.bot ? [hit(m)] : [];
  }
  const lower = q.toLowerCase().slice(0, 32);
  const pool = new Map();
  // Discord's search finds names that start with the text, also of members the bot has not seen since the start.
  const found = await guild.members.search?.({ query: q.slice(0, 32), limit: 25 }).catch(() => null);
  for (const m of found?.values?.() ?? []) pool.set(m.id, m);
  for (const m of guild.members.cache.values()) if (!pool.has(m.id) && names(m).some((n) => n.includes(lower))) pool.set(m.id, m);
  const rank = (m) => (names(m).includes(lower) ? 0 : names(m).some((n) => n.startsWith(lower)) ? 1 : 2);
  return [...pool.values()]
    .filter((m) => !m.user?.bot)
    .sort((a, b) => rank(a) - rank(b) || String(a.displayName).localeCompare(String(b.displayName), 'pl'))
    .slice(0, limit)
    .map(hit);
}

/**
 * What the panel (or Hammer AI) wrote in the creator's Discord field → { id, name, onServer } or { error } (a Polish
 * sentence). An ID of someone not on the server is kept (the code still refuses them their own discount), but no DM
 * can reach them – onServer: false says so.
 */
async function resolve(guild, value) {
  const v = bare(value);
  if (!v) return null;
  if (ID.test(v)) {
    const m = guild ? await guild.members.fetch(v).catch(() => null) : null;
    return m ? { ...hit(m), onServer: true } : { id: v, name: null, username: null, avatar: null, onServer: false };
  }
  if (!guild) return { error: 'Bot nie jest jeszcze na serwerze Discord – wklej ID konta twórcy albo spróbuj za chwilę.' };
  const lower = v.toLowerCase();
  const hits = await search(guild, v, 25);
  const exact = hits.filter((h) => [h.name, h.username].some((n) => String(n ?? '').toLowerCase() === lower));
  if (exact.length === 1) return { ...exact[0], onServer: true };
  if (exact.length > 1) return { error: `Na serwerze jest kilka osób o nicku „${truncate(v, 32)}” – wybierz właściwą z listy podpowiedzi.` };
  if (hits.length === 1) return { ...hits[0], onServer: true };
  return { error: `Nie ma na serwerze nikogo o nicku „${truncate(v, 32)}” – zacznij pisać nick i wybierz osobę z listy (albo wklej ID konta).` };
}

// ───────────── The DMs ─────────────
const money = (units, currency) => require('../web/codes').money(units, currency);
const plural = (n, one, few, many) => {
  const last = n % 10;
  const tens = n % 100;
  return `${n} ${n === 1 ? one : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? few : many}`;
};
const planNames = (p, plans) => (p.plans?.length ? plans.filter((x) => p.plans.includes(x.id)).map((x) => x.name) : []);
const https = (url) => (/^https:\/\/\S+$/.test(String(url ?? '')) ? String(url) : null);
const plain = (value) => require('discord.js').escapeMarkdown(String(value ?? ''), { maskedLink: true, heading: true, bulletedList: true, numberedList: true });

/** The address that fills the code in on the website's Hammer+ window. */
const shareUrl = (site, code) => `${String(site || '').replace(/\/+$/, '')}/hammer-plus?kod=${encodeURIComponent(code)}`;

const HEADINGS = {
  new: (brand) => `## 🎬 Twój kod twórcy w ${brand}`,
  changed: () => '## ✏️ Zmiany w Twoim kodzie twórcy',
  again: () => '## 🎬 Twój kod twórcy – szczegóły',
};

/**
 * The DM with the code's details. change: 'new' (just made) | 'changed' (the owner changed it) | 'again' (sent once
 * more from the panel).
 */
function detailsCard(guild, p, { currency, site, plans = [], change = 'new' } = {}) {
  const brand = config.brand.name;
  const c = container(COLORS.brand);
  const who = p.creator?.name ? `**${plain(p.creator.name)}**` : 'twórco';
  const intro =
    change === 'changed'
      ? `Cześć ${who}! Zmieniliśmy Twój kod na **Hammer+** – tak działa od teraz:`
      : `Cześć ${who}! Masz własny kod na **Hammer+** dla swoich widzów – z nim kupią taniej, a my widzimy, ile osób przyszło od Ciebie. 🧡`;
  header(c, `${(HEADINGS[change] ?? HEADINGS.new)(brand)}\n${intro}`, guild?.iconURL?.({ size: 128 }) ?? null);
  c.addTextDisplayComponents(text(`# \`${p.code}\``));
  c.addSeparatorComponents(divider());
  const chosen = planNames(p, plans);
  const used = p.uses?.length ?? 0;
  const facts = [
    `> 💸 **Rabat:** ${require('../web/codes').promoLabel(p, currency)} na Hammer+`,
    `> 🗂️ **Plany:** ${chosen.length ? chosen.map(plain).join(', ') : 'każdy plan'}`,
    `> 👥 **Limit:** ${p.maxUses ? `${plural(p.maxUses, 'zakup', 'zakupy', 'zakupów')} (zostało ${Math.max(0, p.maxUses - used)})` : 'bez limitu'}`,
    `> 🔁 ${p.oncePerPerson ? 'Każdy widz może go użyć raz' : 'Widz może go użyć wiele razy'}`,
    p.firstOnly ? '> ⭐ Działa tylko przy pierwszym zakupie Hammer+' : null,
    `> ⏳ **Ważny do:** ${p.expiresAt ? `${ts(p.expiresAt, 'f')} (${ts(p.expiresAt, 'R')})` : 'bez końca'}`,
    `> 📊 **Zakupy z Twoim kodem do tej pory:** ${used}`,
    p.active === false ? '> ⏸️ **Kod jest teraz wyłączony** – nie działa, dopóki go nie włączymy.' : null,
  ];
  c.addTextDisplayComponents(text(`### 📋 Szczegóły\n${facts.filter(Boolean).join('\n')}`));
  c.addSeparatorComponents(divider());
  const link = shareUrl(site, p.code);
  c.addTextDisplayComponents(
    text(
      '### ❓ Jak to działa\n' +
        `> **1.** Wrzuć widzom link (w opis filmu, na stream, do bio): ${link} – kod wpisze się sam\n` +
        `> **2.** Albo niech wpiszą \`${p.code}\` w okienku zakupu Hammer+ na stronie\n` +
        '> **3.** Po każdym zakupie z Twoim kodem dostaniesz tu krótką wiadomość\n' +
        `-# Swojego kodu nie możesz użyć sam – jest dla Twoich widzów. Pytania? Napisz do nas ticketem na serwerze ${plain(brand)}.`,
    ),
  );
  if (https(link)) c.addActionRowComponents(row(linkBtn(link, 'Link dla widzów', '🔗')));
  return v2(c);
}

/** The DM after a purchase with the code – which one it is and how many are left; nothing about the buyer. */
function purchaseCard(guild, p, order, { plans = [] } = {}) {
  const c = container(COLORS.success ?? COLORS.brand);
  const n = p.uses?.length ?? 0;
  const plan = plans.find((x) => x.id === order?.plus?.plan)?.name ?? null;
  const left = p.maxUses ? Math.max(0, p.maxUses - n) : null;
  const lines = [
    '## 🎉 Ktoś kupił Hammer+ z Twoim kodem!',
    `Kod \`${p.code}\` – to już **${n}.** zakup${p.maxUses ? ` (z ${p.maxUses})` : ''}${plan ? ` · plan **${plain(plan)}**` : ''}.`,
    left === 0 ? '> Limit się skończył – kod już nie działa. Napisz do nas, jeśli chcesz go przedłużyć.' : left != null && left <= 3 ? `> Zostało jeszcze ${plural(left, 'użycie', 'użycia', 'użyć')}.` : null,
    `-# Dziękujemy, że polecasz ${plain(config.brand.name)}! 🧡`,
  ];
  c.addTextDisplayComponents(text(lines.filter(Boolean).join('\n')));
  return v2(c);
}

/** A DM to the creator → true (delivered) | false (closed DMs, gone from the server, no Discord account set). */
async function dm(guild, p, payload) {
  const id = p?.creator?.discordId;
  if (!guild || !id) return false;
  const member = await guild.members.fetch(id).catch(() => null);
  if (!member) return false;
  return member
    .send(payload)
    .then(() => true)
    .catch(() => false);
}

const details = (guild, p, opts) => dm(guild, p, detailsCard(guild, p, opts));
const purchase = (guild, p, order, opts) => dm(guild, p, purchaseCard(guild, p, order, opts));

module.exports = { search, resolve, details, purchase, detailsCard, purchaseCard, shareUrl };
