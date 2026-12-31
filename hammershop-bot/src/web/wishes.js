'use strict';

/**
 * „Lista życzeń” (the owner, 31 December: „serduszko, info gdy taniej, znajomi widzą co podarować”) – things of the Sklep a player would
 * like to have. Friends see the list when they give a present (friendgifts.js); the launcher says when something on it costs less.
 *
 *   POST shop/wish  { key, on: true | false } | { hidden: true | false } → { shop } – shop.wishes { keys [the newest first], hidden,
 *                   cheaper [{ key, name, price, was }] } – what of it costs less today than usual
 *   GET  shop/wish?of=<account>  → { wishes { name, things [{ key, name, price, was? }] } } – a friend's: only between friends, and not when hidden
 *
 * What the account has for good leaves the list by itself. Kept beside the wallets: store.shop().wishes[mc] = { keys [{ key, at }], hidden }.
 */

const store = require('./store');
const shop = require('./shop');
const codes = require('./codes');

const MOST = 30; // things on one list
const MAX = 50_000; // accounts with a list
const MC = /^[0-9a-f]{32}$/;
const problem = (status, message) => Object.assign(new Error(message), { status });
const community = () => require('./community'); // (it brings the launcher's sessions along)

const all = () => (store.shop().wishes && typeof store.shop().wishes === 'object' ? store.shop().wishes : {});
const rowOf = (mc) => (Object.hasOwn(all(), mc) ? all()[mc] : null);
const itemOf = (key) => { const id = /^item\/([0-9a-f]{10})$/.exec(key)?.[1]; return id ? codes.findItem(id) : null; };

/** A thing as the list shows it, null: it is not sold (any more). then: what it usually cost when it was wished for – a lower price since counts as cheaper too. */
function thing(key, { plus = false, then = 0, now = Date.now() } = {}) {
  const item = itemOf(key);
  if (item) return item.price == null ? null : { key, name: item.name, price: item.price, ...(then > item.price && { was: then }) };
  const entry = shop.BY_KEY.get(key);
  if (!entry || entry.sale === false) return null;
  const price = shop.priceFor(entry, now, plus);
  if (!price) return null;
  const usual = Math.max(shop.basePrice(entry), then);
  const base = plus && !entry.season ? shop.withPlus(usual) : usual;
  return { key, name: shop.labelOf(entry), price, ...(base > price && { was: base }) };
}

const heldOf = (mc, now) => new Set([...shop.heldKeys(mc, now, { forGood: true }), ...codes.ownedBy(mc, now).filter((h) => h.item).map((h) => `item/${h.item.id}`)]);

/** The keys that are still wishes: sold, and not had for good. */
function rowsOf(mc, now = Date.now()) {
  const row = rowOf(mc);
  if (!row?.keys?.length) return [];
  const held = heldOf(mc, now);
  return row.keys.filter(({ key }) => !held.has(key) && (itemOf(key) || shop.BY_KEY.has(key)));
}
const keysOf = (mc, now) => rowsOf(mc, now).map((k) => k.key);
const things = (mc, opts) => rowsOf(mc, opts.now).map((k) => thing(k.key, { ...opts, then: k.p ?? 0 })).filter(Boolean);

/** What GET shop carries. */
function stateFor(mc, { plus = false, now = Date.now() } = {}) {
  return { keys: keysOf(mc, now), hidden: rowOf(mc)?.hidden === true, cheaper: things(mc, { plus, now }).filter((t) => t.was) };
}

/** On the list, off it, or the whole list hidden from friends. */
function change(account, body = {}, { now = Date.now() } = {}) {
  const row = { keys: [], ...rowOf(account.mc) };
  if (typeof body.hidden === 'boolean') row.hidden = body.hidden;
  else {
    const key = String(body.key ?? '').slice(0, 60);
    const rest = row.keys.filter((k) => k.key !== key);
    if (body.on === true) {
      if (!thing(key, { now }) && !shop.BY_KEY.has(key)) throw problem(404, shop.GONE);
      const entry = shop.BY_KEY.get(key);
      if (entry && entry.sale === false) throw problem(404, shop.GONE);
      if (heldOf(account.mc, now).has(key)) throw problem(409, 'Masz to już na zawsze – nie trzeba tego życzyć.');
      const held = heldOf(account.mc, now);
      const live = rest.filter((k) => !held.has(k.key));
      if (live.length >= MOST) throw problem(409, `Na liście życzeń mieści się ${MOST} rzeczy – zdejmij coś, żeby dodać nową.`);
      row.keys = [{ key, at: now, p: entry ? shop.basePrice(entry) : itemOf(key)?.price ?? 0 }, ...live];
    } else if (body.on === false) row.keys = rest;
    else throw problem(400, 'Brakuje pola „on” (na listę albo z listy) albo „hidden”.');
  }
  const data = store.shop(true);
  data.wishes = all();
  if (!row.keys.length && !row.hidden) delete data.wishes[account.mc];
  else {
    if (!Object.hasOwn(data.wishes, account.mc) && Object.keys(data.wishes).length >= MAX) throw problem(503, 'Lista życzeń chwilowo nie działa – spróbuj później.');
    data.wishes[account.mc] = row;
  }
  store.saveShop();
}

/** A friend's list with today's prices for whoever would give it. */
function ofFriend(account, whom, { plus = false, now = Date.now() } = {}) {
  const mc = String(whom ?? '');
  if (!MC.test(mc) || !community().areFriends(account.mc, mc)) throw problem(403, 'Listę życzeń widzą tylko znajomi.');
  const name = String(community().nameOf(mc) || 'Znajomy');
  if (rowOf(mc)?.hidden === true) return { name, hidden: true, things: [] };
  return { name, things: things(mc, { plus, now }) };
}

/** Does this account wish for this very thing (and lets friends see it)? */
const wants = (mc, key, now = Date.now()) => rowOf(mc)?.hidden !== true && keysOf(mc, now).includes(key);

module.exports = { stateFor, change, ofFriend, wants, keysOf, MOST };
