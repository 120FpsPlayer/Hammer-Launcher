'use strict';

/**
 * „Dziennik zmian” – the admin panel (/admin) and Hammer AI (/agent) are one control room: every change either of them
 * makes (and every report from Claude Code) goes on one list with a revision number. Both pages ask
 * GET /api/admin/activity?since=<rev> every few seconds; a change made elsewhere – the other page, another admin, a
 * card Hammer AI prepared, Claude Code – refreshes the part of the page it touched, and the list shows who did what.
 *
 * The lines are the ones the team's log channel on Discord gets (the panel's log), so nothing new is said here: the
 * Discord mention at the end becomes `by`, the first emoji tells the area. The browser tab that made the change sends
 * X-HS-Tab, so it does not refresh itself twice; each page sends X-HS-From (agent / panel), so a change reads „Hammer AI”
 * even when it goes through the panel's API – and „Panel” when the panel uses Hammer AI's (the installer from GitHub).
 */

const store = require('./store');

/**
 * The area of a log line, by how it starts → which tab of the panel / which part of Hammer AI shows it. The order
 * matters: the first row that fits wins (🔨 is the shop's młotki and Hammer+, 🔔 the alert bar and the ping lists).
 * A third entry is a finer look inside the same area (a streamer is handled in the „Partnerstwa” tab, but reads as its own kind).
 */
const AREAS = [
  [/^(?:🚀|⚠️) Hammer Boost:/, 'boost'], // /admin → „Hammer Boost” (src/web/boostadmin.js), and what is paid there
  [/^🚀 \*\*Premiera|^🔒 Premiera|^📢 Ogłoszenie premiery/, 'premiere'],
  [/^📰/, 'news'],
  [/^🔔 (?:Lista „Powiadomienia”|Zatrzymano wysyłkę|Przycisk „Wybierz powiadomienia”)/, 'pings'],
  [/^🔔/, 'alert'],
  [/^🎄/, 'season'],
  [/^🚀|^📦/, 'releases'],
  // „Oferty i subskrypcje” (src/web/offersadmin.js, src/web/offerpay.js) – before 🔁 (the bot) and 🎁 (the codes)
  [/^🎁 (?:Nowa oferta|Oferta)|^🗑️ Usunięto ofertę|^🔁 (?:Nowa subskrypcja|Subskrypcja)|^🔕 Subskrypcja|^⚠️ (?:Płatność za subskrypcję|Subskrypcja)/, 'offers'],
  [/^🔨 (?:Paczki młotków|Paczka \*\*|Sklep launchera|\*\*[^*]*młotk|Zabrano)/, 'shop'],
  [/^🔨|^💎/, 'plus'],
  [/^📢|^🗑️ Usunięto ogłoszenie/, 'announcements'],
  [/^✉️|^🗑️ Usunięto wiadomość/, 'messages'],
  [/^🎥 (?:Nowy streamer|Zmieniono streamera|Usunięto streamera)/, 'partners', 'streamers'], // (a streamer is added, changed and removed in the same tab)
  [/^🤝/, 'partners'],
  [/^🎬 (?:Nowy twórca Media|Zmienione dane twórcy Media|Usunięty twórca Media)/, 'media'], // /admin → „Media” (src/web/mediaadmin.js)
  [/^🎀/, 'things'], // /admin → „Przedmioty” (src/web/thingsadmin.js)
  [/^🏅/, 'seasons'], // /admin → „Sezony” (src/web/seasonsadmin.js), and what the season's clock tells
  [/^📅/, 'events'], // /admin → „Wydarzenia” (src/web/eventsadmin.js), and what its clock tells
  [/^🏷️|^🎬|^🎁/, 'codes'],
  [/^⭐/, 'featured'],
  [/^🖼️|^📊|^⛔|^✅|^🚩/, 'community'],
  [/^🏆/, 'contests'],
  [/^🗳️|^🗑️ Usunięto głosowanie/, 'votes'], // /admin → „Głosowanie” (src/web/polls.js)
  [/^🎉/, 'contests'], // a Discord giveaway started, ended or rerolled from the panel – the same tab
  [/^🧹/, 'stats'],
  [/^😀|^🧩/, 'discord'],
  [/^🛒|^💳|^⚠️ \*\*Płatność/, 'orders'],
  [/^🎵/, 'tiktok'], // old lines only – the TikTok tab is gone (18 December), nothing writes them any more
  [/^🔄|^↩️|^🔁|^📥|^⚠️ Restart/, 'bot'],
  [/^🤖/, 'tasks'],
];
const rowOf = (text) => AREAS.find(([re]) => re.test(text)) ?? null;
const areaOf = (text) => rowOf(text)?.[1] ?? 'other';
/**
 * How each kind reads in the list – the same on the Pulpit and in Hammer AI: [icon, name, the panel's tab that shows it
 * (null: it lives in Hammer AI or on Discord only)].
 */
const LOOKS = {
  premiere: ['🚀', 'Premiera', 'pulpit'],
  news: ['📰', 'Aktualności', 'aktualnosci'],
  pings: ['🔔', 'Powiadomienia', null],
  alert: ['🔔', 'Komunikat', 'komunikat'],
  season: ['🎄', 'Motyw sezonowy', 'komunikat'],
  releases: ['📦', 'Wersje launchera', 'wersje'],
  shop: ['🔨', 'Sklep i młotki', 'sklep'],
  plus: ['💎', 'Hammer+', 'plus'],
  offers: ['🎁', 'Oferty i subskrypcje', 'plus'],
  boost: ['🚀', 'Hammer Boost', 'boost'],
  announcements: ['📢', 'Ogłoszenia', 'ogloszenia'],
  messages: ['✉️', 'Wiadomości', 'wiadomosci'],
  partners: ['🤝', 'Partnerstwa', 'partnerstwa'],
  streamers: ['🎥', 'Streamerzy', 'partnerstwa'],
  codes: ['🏷️', 'Kody', 'kody'],
  things: ['🎀', 'Przedmioty', 'przedmioty'],
  seasons: ['🏅', 'Sezony', 'sezony'],
  events: ['📅', 'Wydarzenia', 'wydarzenia'],
  media: ['🎬', 'Media', 'media'],
  featured: ['⭐', 'Polecane serwery', 'serwery'],
  community: ['🖼️', 'Społeczność', 'spolecznosc'],
  contests: ['🏆', 'Konkursy', 'konkursy'],
  votes: ['🗳️', 'Głosowanie', 'glosowanie'],
  stats: ['📊', 'Statystyki', 'pulpit'],
  discord: ['💬', 'Discord', 'pulpit'],
  orders: ['💳', 'Zamówienia i płatności', 'zamowienia'],
  tiktok: ['🎵', 'TikTok', null],
  bot: ['⚙️', 'Bot', null],
  tasks: ['🤖', 'Zadania', null],
  other: ['•', 'Inne', null],
};
/** Areas a line could only get before the list above knew its kind – such a line is sorted again when it is shown. */
const RESORT = new Set(['plus', 'alert', 'other']);
/** → { area, icon, label, go } of a stored item (go: the panel's tab to open, or null). */
function lookOf(item) {
  const row = rowOf(item.text);
  const area = RESORT.has(item.area) && row ? row[1] : item.area;
  const [icon, label, go] = LOOKS[(row && row[1] === area && row[2]) || area] ?? LOOKS.other;
  return { area, icon, label, go };
}
/** What only the owner sees (the admins' panel shows the rest): the owner's work with Claude Code. */
const OWNER_ONLY = new Set(['tasks']);
const SOURCES = new Set(['panel', 'agent', 'claude', 'bot']);
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

/**
 * One change: the log line (with its „ · <@id>” at the end, as the panel's log has it) → the journal's item.
 * req: the request that made it (its X-HS-Tab / X-HS-From headers), when there is one.
 */
function record(line, { source = 'panel', req = null } = {}) {
  try {
    let text = clean(line, 600);
    const mention = / · <@!?(\d{1,25})>$/.exec(text);
    if (mention) text = text.slice(0, mention.index).trim();
    if (!text) return null;
    const from = String(req?.headers?.['x-hs-from'] ?? '');
    const tab = /^[\w-]{6,40}$/.test(String(req?.headers?.['x-hs-tab'] ?? '')) ? String(req.headers['x-hs-tab']) : null;
    // the page that sent it decides between the two (the panel can fetch the installer through Hammer AI's API, Hammer AI
    // publishes through the panel's API); Claude Code and the bot stay what they are
    const src = (source === 'panel' || source === 'agent') && (from === 'agent' || from === 'panel') ? from : SOURCES.has(source) ? source : 'panel';
    return store.addActivity({ text: text.replace(/^(\S+) Hammer AI: /u, '$1 '), source: src, area: areaOf(text), by: mention ? mention[1] : null, tab });
  } catch {
    return null; // the journal never stops a change
  }
}

const nameOf = (id) => {
  if (!id) return null;
  const u = store._state().users?.[id];
  return u ? u.name || u.username || null : null;
};
const view = (item) => ({ rev: item.rev, at: item.at, text: item.text, source: item.source, ...lookOf(item), by: item.by ? { id: item.by, name: nameOf(item.by) } : null, tab: item.tab ?? null });

/**
 * The journal for a page: { rev, items (newest first), reset } – since: the revision the page has (items after it,
 * at most `limit`); a revision from before „Start od zera” / another data folder → reset: true and the newest items.
 */
function since(rev, { owner = false, limit = 50 } = {}) {
  const now = store.activityRev();
  const from = Number.isFinite(Number(rev)) && rev !== null && rev !== '' ? Number(rev) : null;
  const reset = from !== null && from > now;
  const items = store
    .activityList()
    .filter((i) => (from === null || reset ? true : i.rev > from) && (owner || !OWNER_ONLY.has(i.area)))
    .slice(0, Math.max(1, Math.min(200, limit)))
    .map(view);
  return { rev: now, items, reset };
}

const SOURCE_NAMES = { panel: 'Panel', agent: 'Hammer AI', claude: 'Claude Code', bot: 'Bot' };
/**
 * The journal a page at a time – the Pulpit's „Dziennik zmian” with its search: { rev, reset: false, items, total,
 * page, pages, limit, q } (src/web/paging.js). q looks in the line, its kind, who made it and where from.
 */
function page(asked, { owner = false } = {}) {
  const visible = store.activityList().filter((i) => owner || !OWNER_ONLY.has(i.area));
  const out = require('./paging').pageOf(visible.map(view), asked, { text: (v) => [v.text.replace(/\*\*/g, ''), v.label, v.by?.name, SOURCE_NAMES[v.source]] });
  return { rev: store.activityRev(), reset: false, ...out };
}

module.exports = { record, since, page, areaOf, lookOf, AREAS, LOOKS };
