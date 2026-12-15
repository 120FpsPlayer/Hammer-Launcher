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

/** The area of a log line, by its first emoji → which tab of the panel / which part of Hammer AI shows it. */
const AREAS = [
  [/^🚀 \*\*Premiera|^🔒 Premiera|^📢 Ogłoszenie premiery/, 'premiere'],
  [/^📰/, 'news'],
  [/^🔔/, 'alert'],
  [/^🎄/, 'season'],
  [/^🚀|^📦/, 'releases'],
  [/^🔨/, 'plus'],
  [/^📢|^🗑️ Usunięto ogłoszenie/, 'announcements'],
  [/^✉️|^🗑️ Usunięto wiadomość/, 'messages'],
  [/^🤝|^🎥 (?:Nowy streamer|Zmieniono streamera|Usunięto streamera)/, 'partners'], // (🎥 – a streamer added, changed or removed in the same tab)
  [/^⭐/, 'featured'],
  [/^🖼️|^📊|^⛔|^✅/, 'community'],
  [/^🏆/, 'contests'],
  [/^🧹/, 'stats'],
  [/^🔄|^↩️|^🔁|^📥|^⚠️ Restart/, 'bot'],
  [/^🤖/, 'tasks'],
];
const areaOf = (text) => AREAS.find(([re]) => re.test(text))?.[1] ?? 'other';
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
const view = (item) => ({ rev: item.rev, at: item.at, text: item.text, source: item.source, area: item.area, by: item.by ? { id: item.by, name: nameOf(item.by) } : null, tab: item.tab ?? null });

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

module.exports = { record, since, areaOf, AREAS };
