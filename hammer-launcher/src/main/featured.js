'use strict';

/**
 * Polecane serwery – the Minecraft servers the shop recommends:  GET <shop API>/featured  →
 *   { servers: [{ id, name, address, description, tags: [string], icon: <https URL or null>, mc, loader, pack, bumped }],
 *     bumpedAt, nextBumpAt }
 * A public route, asked through the shop API client (shopapi.js) without a code and kept for 5 minutes.
 *
 * Bumps: the servers take turns at the top – every 2 hours the website puts the next one first (hammershop-bot
 * src/features/featured.js) and sends the list already in that order, `bumped: true` on the one on top and the ISO
 * times of this turn and the next. The order is the website's alone (every launcher shows the same server on top):
 * it is kept as it comes, the bumped server first. Its entry here gets `bumped: true` and `bumpedUntil` (ms); the list
 * is asked again soon after that moment, not only every 5 minutes. A website from before the bumps sends no times –
 * then nothing is marked and the order is simply its own.
 *
 * „Serwer specjalny” (a box at a partner in the website's panel): such an entry has `special: true`, stands above all the
 * others whoever has the turn, and the window draws it in a golden frame with a light running round it.
 *
 * Everything in the answer is untrusted text: each field is checked or cut to its length here, the window shows
 * it as text only, and the icon is only an address for an <img> – never fetched by this process. When the shop
 * is not reachable or has no list, the answer is simply an empty list: the card is not shown and nothing errors.
 * No Electron here.
 */

const { LOADERS } = require('./instances');
const { cleanAddress } = require('./servers');
const { cleanIcon, MC_VERSION, PACK } = require('./invite');

const TTL = 5 * 60 * 1000;
const RETRY = 60 * 1000; // after a failed try the shop is not asked again for a minute
const TURN_MAX = 24 * 60 * 60 * 1000; // a turn at the top longer than a day is not believed (a broken or hostile answer)
const AFTER_BUMP = 5 * 1000; // the list is asked again this long after the next bump…
const SPREAD = 25 * 1000; // …plus up to this much, so the launchers do not all ask in the same second
const SOONEST = 30 * 1000; // and never more often than this (a clock a little ahead of the website's)
const MAX_SERVERS = 100; // the website's own limit (hammershop-bot src/features/featured.js)
const MAX_TAGS = 6;
const LIMITS = { name: 40, description: 200, tag: 20 };

/** One line of plain text, cut to `max` characters: control and text-direction characters become spaces. */
const text = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');

/** One entry of the list, checked – null when it has no usable name or address. */
function cleanServer(raw, index = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.address !== 'string') return null;
  let address;
  try {
    address = cleanAddress(raw.address);
  } catch {
    return null;
  }
  const name = text(raw.name, LIMITS.name);
  if (!name) return null;
  const tags = [...new Set((Array.isArray(raw.tags) ? raw.tags : []).map((t) => text(t, LIMITS.tag)).filter(Boolean))].slice(0, MAX_TAGS);
  const mc = typeof raw.mc === 'string' && MC_VERSION.test(raw.mc.trim()) ? raw.mc.trim() : null;
  const loader = typeof raw.loader === 'string' && LOADERS.includes(raw.loader.trim().toLowerCase()) ? raw.loader.trim().toLowerCase() : null;
  const pack = typeof raw.pack === 'string' && PACK.test(raw.pack.trim()) ? raw.pack.trim() : null;
  return {
    id: typeof raw.id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(raw.id) ? raw.id : `serwer-${index + 1}`,
    name,
    address,
    description: text(raw.description, LIMITS.description),
    tags,
    icon: typeof raw.icon === 'string' ? cleanIcon(raw.icon) : null,
    mc,
    loader,
    pack,
    ...(raw.special === true && { special: true }),
  };
}

/** The whole answer, checked: at most MAX_SERVERS, each address and each id once. */
function cleanList(servers) {
  const out = [];
  const addresses = new Set();
  const ids = new Set();
  for (const [i, raw] of (Array.isArray(servers) ? servers : []).slice(0, MAX_SERVERS * 4).entries()) {
    const server = cleanServer(raw, i);
    if (!server || addresses.has(server.address.toLowerCase())) continue;
    const wanted = server.id;
    for (let n = 2; ids.has(server.id); n += 1) server.id = `${wanted.slice(0, 56)}-${n}`;
    addresses.add(server.address.toLowerCase());
    ids.add(server.id);
    out.push(server);
    if (out.length >= MAX_SERVERS) break;
  }
  return out;
}

/**
 * The whole answer → { servers, until } – the checked list: special servers, then the server on top, marked `bumped: true` and
 * `bumpedUntil` (ms), and until when that turn lasts (null without a believable turn). A plain list (a website from
 * before the bumps, or a test's stand-in) is a list without a turn.
 */
function cleanAnswer(answer, nowMs = Date.now()) {
  const raw = Array.isArray(answer) ? answer : answer && typeof answer === 'object' && Array.isArray(answer.servers) ? answer.servers : null;
  const checked = cleanList(raw);
  const servers = [...checked.filter((s) => s.special), ...checked.filter((s) => !s.special)];
  const next = typeof answer?.nextBumpAt === 'string' ? Date.parse(answer.nextBumpAt) : NaN;
  const since = typeof answer?.bumpedAt === 'string' ? Date.parse(answer.bumpedAt) : NaN;
  const top = (raw ?? []).find((s) => s && typeof s === 'object' && s.bumped === true);
  let address = null;
  try {
    address = top && typeof top.address === 'string' ? cleanAddress(top.address).toLowerCase() : null;
  } catch {
    address = null;
  }
  const at = address ? servers.findIndex((s) => !s.special && s.address.toLowerCase() === address) : -1;
  // A turn that makes sense: it began before it ends, it ends within a day, and it has not been over for long.
  if (at < 0 || !(next > since) || next - since > TURN_MAX || next > nowMs + TURN_MAX || next < nowMs - TURN_MAX) return { servers, until: null };
  const [first] = servers.splice(at, 1); // (the website sends it first – a list that does not is put right)
  const above = servers.findIndex((s) => !s.special);
  servers.splice(above < 0 ? servers.length : above, 0, { ...first, bumped: true, bumpedUntil: next }); // right under the special ones
  return { servers, until: next };
}

/** `api` is the shop API client (getFeatured). list() never throws. */
function createFeatured({ api, now = () => Date.now(), ttl = TTL, retry = RETRY, spread = () => Math.random() * SPREAD }) {
  let cache = null; // { at, servers, until } – until: when the list is asked again
  let running = null;

  async function load() {
    const at = now();
    try {
      const answer = cleanAnswer(await api.getFeatured(), at);
      // Every 5 minutes – and soon after the next bump, so the new server on top shows within half a minute.
      const turn = answer.until === null ? Infinity : Math.max(at + SOONEST, answer.until + AFTER_BUMP + spread());
      cache = { at, servers: answer.servers, until: Math.min(at + ttl, turn) };
    } catch {
      // The shop is not online (yet): the last good list stays for now, and the next try waits a minute.
      cache = { at, servers: cache?.servers ?? [], until: at + retry };
    }
    return cache.servers;
  }

  const copy = (servers) => servers.map((s) => ({ ...s, tags: [...s.tags] }));

  /**
   * [{ id, name, address, description, tags, icon, mc, loader, pack }] – [] when there is nothing to show; the server
   * on top now (first, or first under the special ones) also has bumped: true and bumpedUntil (ms).
   */
  async function list() {
    if (cache && now() < cache.until) return copy(cache.servers);
    running ??= load().finally(() => (running = null));
    return copy(await running);
  }

  /** One server of the current list by id – null when it is not (or no longer) there. */
  async function find(id) {
    return (await list()).find((s) => s.id === id) ?? null;
  }

  return { list, find };
}

module.exports = { createFeatured, cleanServer, cleanList, cleanAnswer, TTL, RETRY, AFTER_BUMP, SPREAD, SOONEST, MAX_SERVERS, MAX_TAGS, LIMITS };
