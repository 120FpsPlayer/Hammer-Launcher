'use strict';

/**
 * Pages and search for the admin panel's long lists (/admin – „Ostatnio wystawione”, „Ostatnie ruchy”, the giveaways,
 * the orders…): a list that grows for years is never sent whole. Every such route takes
 *
 *   ?q=      the search – case and Polish letters do not matter („lukasz” finds „Łukasz”), every word has to be there
 *   ?page=   1, 2, … – past the last page: the last page
 *   ?limit=  rows per page, 1–100
 *
 * and answers { items, total, page, pages, limit, q } – total: how many rows match the search (all of them without one).
 * The panel's own pager (web/public/assets/admin.js pager) searches the short lists it gets whole the same way.
 */

const MAX_LIMIT = 100;
const MAX_Q = 80;

/** Lower case without accents: „Łukasz Żółw” → „lukasz zolw” (= admin.js fold). */
const fold = (text) => String(text ?? '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Was the list asked for in pages (?q=, ?page= or ?limit=)? – an older caller without them keeps the old answer. */
const asked = (url) => ['q', 'page', 'limit'].some((k) => url?.searchParams?.has(k));

/** ?q= ?page= ?limit= of a request → { q, page, limit } (limit: the list's own default when none or a wrong one is given). */
function params(url, { limit = 25 } = {}) {
  const get = (k) => url?.searchParams?.get(k) ?? '';
  const q = String(get('q')).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_Q);
  const page = Math.max(1, Math.floor(Number(get('page'))) || 1);
  const n = Math.floor(Number(get('limit')));
  return { q, page, limit: Number.isFinite(n) && n >= 1 ? Math.min(MAX_LIMIT, n) : limit };
}

/** What the search looks in, as one string: a value, or a list of them (empty ones left out). */
const flat = (value) => (Array.isArray(value) ? value.flat(Infinity).filter((v) => v !== null && v !== undefined && v !== '').join(' ') : String(value ?? ''));

/** q → (text) → does every word of q appear in it? */
function matcher(q) {
  const words = fold(q).split(' ').filter(Boolean);
  return (text) => {
    const hay = fold(flat(text));
    return words.every((w) => hay.includes(w));
  };
}

/**
 * One page of a list that is already in its order (newest first, richest first…). text(item) → what the search looks
 * in (a string or a list of strings); row(item) → what the page sends of it (built only for the rows on the page).
 */
function pageOf(list, { q = '', page = 1, limit = 25 } = {}, { text = (x) => x, row = (x) => x } = {}) {
  const hit = q ? matcher(q) : null;
  const found = hit ? list.filter((item) => hit(text(item))) : list;
  const size = Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit) || 25));
  const pages = Math.max(1, Math.ceil(found.length / size));
  const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { items: found.slice((at - 1) * size, at * size).map((item) => row(item)), total: found.length, page: at, pages, limit: size, q };
}

module.exports = { MAX_LIMIT, MAX_Q, fold, asked, params, matcher, pageOf };
