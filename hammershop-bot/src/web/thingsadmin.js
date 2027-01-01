'use strict';

/**
 * /admin → „Przedmioty” (the owner, 26 December: „żebym mógł zmieniać daty i wszystko w przedmiotach, do kiedy można go odebrać,
 * przycisk, który daje ją każdemu teraz … i więcej takich funkcji”): every thing of the launcher in one place – what it costs,
 * whether Hammer+ gives it, until when it can be got, who has it – and the hand of the owner: give it to everybody, to
 * chosen players, take it back, undo a whole „rozdanie”, change what a title to earn asks for. Everybody who may open the
 * panel sees it; only the owner changes anything (it is worth money).
 *
 * The page is web/public/assets/admin-things.js. The rules live elsewhere: src/web/drops.js (rozdania), src/web/titles.js
 * (titles to earn), src/web/shop.js (prices, the set of Hammer+, limited editions – saved with PUT shop/settings and
 * shop/limited), src/web/codes.js (items on a code).
 *
 *   GET    things                        { things [{ key, group, groupName, name, label, picture, icon, price, own, plus,
 *                                        plusFixed?, limited?, earned?, owners, item?, waits? }], titles, drops, players
 *                                        { all, week, month, plus }, limits, canEdit, now }
 *   GET    things/owners?key=&q=&page=   who has a thing – { items [{ mc, nick, at, via, item?, until }], … } (src/web/paging.js)
 *   GET    things/player?nick=           one account: { account, known { first, seen } | null, hammers, plus, things, titles,
 *                                        passes [{ n, name, at, via, price?, of? }], passNext { n, name } } (battle passes – battlepass.js)
 *   GET    things/drops/<id>/people      who got a „rozdanie”
 *   POST   things/drops/preview          what would happen: { people, had, short, hammers, words, whoText, missing [nick] }
 *   POST   things/drops                  „Daj teraz” { parts, who { type, days?, before?, nicks? }, until?, name?, text?, quiet?,
 *                                        notify? { title, text } | null (the note on the player's screen) }
 *   PUT    things/drops/<id>             { name?, text?, quiet?, notify?, until? } | { end: true }
 *   DELETE things/drops/<id>             „Cofnij”
 *   PUT    things/welcome                „Prezent na start” { on?, parts?, name?, text?, notify? } (drops.js setWelcome); its state is
 *                                        `welcome` of GET things, `offers` there: the owner's offers as sets of parts to start from
 *   POST   things/take                   { key, mc, item? } – a thing from one account; { mc, hammers: N | 'all' } – młotki (never more
 *                                        than there are) → { taken, hammers }; { mc, plus: true } – its whole Hammer+
 *                                        (src/features/hammerplus.js takeAway); { mc, pass: n } – the battle pass of season n
 *   POST   things/pass                   { mc, nick } – a battle pass for free: the season that runs, or the next one it has none for
 *   POST   things/titles/<id>/preview    what a new rule would change: { had, after, lost, kept }
 *   PUT    things/titles/<id>            { need?, before?, until?, off?, keep? } | { reset: true, keep? }
 */

const drops = require('./drops');
const chat = require('./chat');
const titles = require('./titles');
const reforge = require('./reforge');
const battlepass = require('./battlepass');
const shop = require('./shop');
const codes = require('./codes');
const limited = require('./limited');
const store = require('./store');
const paging = require('./paging');
const giftcodes = require('./giftcodes');
const offers = require('./offers');
const { plural } = require('../lib/utils');

const rewards = () => require('../features/giveawayrewards');
const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const number = (n) => Number(n).toLocaleString('pl-PL');
const people = (n) => `${number(n)} ${plural(n, 'osoba', 'osoby', 'osób')}`;
const people2 = (n) => `${number(n)} ${n === 1 ? 'osoby' : 'osób'}`; // „dla 1 osoby, dla 5 osób”
const DAY = 86_400_000;

const plusOf = (h) => (mc) => {
  try {
    return Boolean(h.plus?.running?.(mc));
  } catch {
    return false; // (the bot is not on its server this moment)
  }
};
const named = (id) => (id ? { id, name: store._state().users[id]?.name ?? null } : null);
const EARNED_KEY = /^title\/(title_[a-z]+)$/;
const isEarned = (key) => titles.EARNED.some((t) => `title/${t.id}` === key);

/** Every thing with everything the owner can set about it. */
function thingsJson(now) {
  const set = new Map(shop.settingsJson(now).things.map((t) => [t.key, t]));
  const owners = shop.ownerCounts(now);
  const byTitle = new Map(titles.rows(now).map((t) => [t.key, t]));
  const looks = rewards().looks().map((t) => {
    const s = set.get(t.key);
    return {
      ...t, price: s ? s.price : null, own: Boolean(s?.own), plus: Boolean(s?.plus), ...(s?.plusFixed && { plusFixed: true }), ...(s?.plusNever && { plusNever: true }),
      owners: (owners.get(t.key) ?? 0) + (byTitle.get(t.key)?.earned ?? 0),
    };
  });
  // the items on a code as the picker has them – and the ones that are sold out or over, which it leaves out
  const pick = new Map(rewards().things({ now, withOver: true }).filter((t) => t.item).map((t) => [t.key, t]));
  const items = codes.items().map((item) => {
    const key = `item/${item.id}`;
    const row = codes.itemRow(item, now);
    const t = pick.get(key) ?? { key, group: 'item', groupName: 'Przedmiot na kod', icon: '🎁', name: item.name, label: item.name, picture: row.picture, item: { type: item.type, typeName: row.typeName, code: item.code, og: Boolean(item.og), left: 0, active: item.active !== false } };
    return { ...t, price: item.price ?? null, owners: row.holding, item: { ...t.item, id: item.id, state: row.state, startsAt: item.startsAt ?? null, expiresAt: item.expiresAt ?? null, maxPeople: item.maxPeople ?? null } };
  });
  return [...looks, ...items];
}

function overview(h, { owner, now = Date.now() }) {
  const all = drops.players();
  const has = plusOf(h);
  const seen = (days) => all.filter((p) => p.seen >= now - days * DAY).length;
  const things = thingsJson(now);
  const welcome = drops.welcomeJson(now);
  return {
    things, welcome: { ...welcome, by: named(welcome.by) }, offers: offerSets(new Set(things.map((t) => t.key))), titles: titles.rows(now), drops: drops.rows(now).map((d) => ({ ...d, by: named(d.by) })),
    players: { all: all.length, week: seen(7), month: seen(30), plus: all.filter((p) => has(p.mc)).length },
    limits: { nicks: drops.MAX_NICKS, days: drops.MAX_ACTIVE_DAYS, hammers: shop.MAX_PRIZE, parts: giftcodes.MAX_PARTS, notify: drops.NOTIFY },
    // the note on the screen: the launcher that shows it, and whether the published one is still older
    notifyFrom: drops.NOTIFY_FROM, notifyWaits: Boolean(store.currentRelease()?.version) && shop.olderThan(store.currentRelease().version, drops.NOTIFY_FROM),
    plusDays: [1, 3, 7, 14, 30, 90], canEdit: owner, now,
  };
}

/** What an offer gives, as the parts of a present (Hammer+ of every month: one month). Empty ones and what is not there any more fall out. */
function offerParts(o, things) {
  const plus = o.plus ? { type: 'plus', days: o.plus.forever ? 0 : o.plus.days ?? 30 } : null;
  return [plus, o.hammers ? { type: 'hammers', amount: o.hammers } : null, ...(o.things ?? []).filter((k) => things.has(k)).map((key) => ({ type: 'thing', key }))].filter(Boolean);
}
const offerSets = (things) => offers.list().map((o) => ({ id: o.id, name: o.name, parts: offerParts(o, things) })).filter((o) => o.parts.length);

/** Everything one account has: from the wallet, from items on a code, the titles it earned. */
function playerJson(h, account, now = Date.now()) {
  const known = store.communityPeek('players')?.[account.mc] ?? null;
  const looks = new Map([...rewards().looks().map((t) => [t.key, t]), ...rewards().seasonLooks()]);
  const out = new Map();
  for (const { item, owner } of codes.ownedBy(account.mc, now)) {
    const thing = item.type === 'sky' ? `sky/${item.sky}` : codes.thingOf(item);
    const onCode = !item.shop && !item.earned;
    const key = onCode ? `item/${item.id}` : thing;
    if (!key || out.has(key)) continue;
    const look = looks.get(thing ?? '');
    const picture = onCode && codes.keyOf(item) ? `/api/launcher/items/${codes.keyOf(item)}.png` : look?.picture ?? null;
    out.set(key, {
      key, name: item.name, group: look?.group ?? 'item', icon: look?.icon ?? '🎁', picture, ...(look?.moving && { moving: true }), at: owner.at ?? null, until: owner.until ?? null, ...(owner.n && { n: owner.n }),
      via: item.earned ? 'earned' : onCode ? 'item' : item.season ? 'season' : 'wallet', ...(item.season && { season: item.season }), owner: item.ref?.id === titles.OWNER.title,
    });
  }
  return {
    account: { mc: account.mc, nick: account.nick }, known: known && { first: known.first ?? null, seen: known.seen ?? null }, hammers: shop.balanceOf(account.mc), plus: h.plus?.until?.(account.mc) ?? null,
    subs: offers.subsOf(account.mc).filter(offers.live).map((x) => x.name), // the next payment of a running subscription gives again
    things: [...out.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), titles: titles.progress(account.mc, now),
    passes: battlepass.listFor(account.mc), passNext: battlepass.nextFor(account.mc, now),
    words: reforge.wordsBy(account.mc), // what they wrote on their things: an engraving, a pet's name
  };
}

/** Who has a thing, the newest first – for a title to earn with those who earned it. */
function ownersOf(key, now) {
  const item = /^item\/([0-9a-f]{10})$/.exec(key)?.[1];
  if (item) {
    const it = codes.findItem(item);
    if (!it) throw problem(404, 'Nie ma takiego przedmiotu.');
    return it.owners.filter((o) => o.until == null || o.until > now).map((o) => ({ mc: o.mc, nick: o.nick, at: o.at, via: 'item', item: { id: it.id, name: it.name, code: it.code }, until: o.until ?? null, n: o.n })).reverse();
  }
  const rows = shop.ownerRows(key, now);
  const title = EARNED_KEY.exec(key)?.[1];
  if (!title || !isEarned(key)) return rows;
  return [...rows, ...titles.holders(title, now).map((o) => ({ mc: o.mc, nick: o.nick, at: o.at, via: 'earned', until: null }))];
}

/** The nicknames typed → the accounts (Mojang) and the ones nobody has. */
async function lookup(h, raw) {
  const nicks = [...new Set((Array.isArray(raw) ? raw : String(raw ?? '').split(/[\s,;]+/)).map((n) => String(n).trim()).filter(Boolean))];
  if (nicks.length > drops.MAX_NICKS) throw problem(400, `Najwyżej ${drops.MAX_NICKS} nicków naraz.`);
  const accounts = [];
  const missing = [];
  for (const nick of nicks) {
    if (!/^\w{3,16}$/.test(nick)) {
      missing.push(nick.slice(0, 20));
      continue;
    }
    try {
      const found = await h.plus.lookup(nick);
      accounts.push({ mc: found.mc, name: found.nick });
    } catch (err) {
      if (!err.missing) throw err; // Mojang is away: nobody is „missing” because of that
      missing.push(nick);
    }
  }
  return { accounts, missing };
}

const partsLog = (d) => giftcodes.partsWords(d.parts);

async function handle(req, res, url, h, { arg, method, owner, log, user }) {
  const now = Date.now();
  const [kind, id, sub] = String(arg ?? '').split('/');
  const page = (rows, opts) => h.send(res, 200, paging.pageOf(rows, paging.params(url, { limit: 20 }), opts), { 'cache-control': 'no-store' });
  if (method === 'GET') {
    if (!arg) return h.send(res, 200, overview(h, { owner, now }), { 'cache-control': 'no-store' });
    if (kind === 'owners') return page(ownersOf(url.searchParams.get('key') ?? '', now), { text: (o) => [o.nick, o.mc, o.item?.code] });
    if (kind === 'drops' && sub === 'people') {
      if (!drops.byId(id)) return h.fail(res, 404, 'Nie ma takiego rozdania.');
      return page(drops.peopleOf(id), { text: (o) => [o.nick, o.mc] });
    }
    if (kind === 'player') {
      if (h.limited(req, 'things-player', 60)) return h.fail(res, 429, 'Za dużo wyszukiwań naraz – odczekaj chwilę.');
      const account = await h.plus.lookup(line(url.searchParams.get('nick'), 20));
      return h.send(res, 200, playerJson(h, account, now), { 'cache-control': 'no-store' });
    }
    return h.fail(res, 404, 'Nie znaleziono');
  }

  if (!owner) return h.fail(res, 403, 'To może zrobić tylko właściciel serwera.');
  const body = method === 'DELETE' ? {} : Object((await h.jsonBody(req)) ?? {});

  if (kind === 'drops') {
    if (method === 'POST' && (!id || id === 'preview')) {
      const named_ = body.who?.type === 'nicks' ? await lookup(h, body.who.nicks) : { accounts: [], missing: [] };
      const ctx = { accounts: named_.accounts, plusOf: plusOf(h), now };
      if (id === 'preview') return h.send(res, 200, { ...drops.preview(body, ctx), missing: named_.missing });
      if (h.limited(req, 'things-drop', 10)) return h.fail(res, 429, 'Za dużo rozdań naraz – odczekaj minutę.');
      if (named_.missing.length) return h.fail(res, 400, `Nie ma takich kont Minecraft: ${named_.missing.join(', ')}. Popraw nicki.`);
      const done = await drops.create(body, { ...ctx, by: user.id, grantPlus: h.plus?.gift ?? null });
      const d = done.drop;
      if (!d.quiet || d.notify) chat.nudge(Object.keys(d.got)); // who has the launcher on hears of it now, not with the next news feed
      const to = d.who.type === 'nicks' ? (named_.accounts.length === 1 ? `\`${named_.accounts[0].name}\`` : `${named_.accounts.length} wybrani gracze`) : drops.whoText(d.who);
      await log(`🎀 Rozdanie „${d.name}”: ${partsLog(d)} – ${to} · dostało ${people(done.people)}${done.had ? `, ${people(done.had)} już to miało` : ''}${done.failed ? `, ⚠️ nie udało się: ${done.failed}` : ''}${d.until ? ` · nowi gracze do ${limited.moment(d.until)}` : ''}${d.notify ? ' · 🔔 z powiadomieniem na ekranie' : ''}`, { coin: true });
      return h.send(res, 200, { done: { people: done.people, had: done.had, failed: done.failed, why: done.why }, drop: drops.row(d, now), ...overview(h, { owner, now }) });
    }
    if (method === 'PUT' && id) {
      const d = drops.edit(id, body, { now });
      await log(`🎀 Rozdanie „${d.name}”: ${body.end === true ? 'nowi gracze już go nie dostają' : `zmienione${d.until && drops.open(d, now) ? ` – nowi gracze do ${limited.moment(d.until)}` : ''}`}`);
      return h.send(res, 200, overview(h, { owner, now }));
    }
    if (method === 'DELETE' && id) {
      const gone = drops.undo(id, { now });
      await log(`🎀 Cofnięte rozdanie „${gone.drop.name}”: zabrano od ${people2(gone.people)}${gone.hammers ? ` (w tym ${number(gone.hammers)} 🔨)` : ''}`, { coin: true });
      return h.send(res, 200, { undone: { people: gone.people, things: gone.things, hammers: gone.hammers }, ...overview(h, { owner, now }) });
    }
  }

  if (kind === 'welcome' && method === 'PUT') {
    const was = drops.welcomeJson(now);
    const w = drops.setWelcome(body, { by: user.id, now });
    const gives = w.parts.length ? partsLog(w) : 'nic';
    if (w.on !== was.on) await log(w.on ? `🎉 Prezent na start **włączony**: każdy nowy gracz dostaje ${gives}` : `🎉 Prezent na start **wyłączony** – dostało go ${people(w.people)}`, { coin: true });
    else await log(`🎉 Prezent na start zmieniony${w.on ? '' : ' (wyłączony)'}: ${gives}`, { coin: true });
    return h.send(res, 200, overview(h, { owner, now }));
  }

  if (kind === 'take' && method === 'POST') {
    const key = String(body.key ?? '');
    const mc = String(body.mc ?? '');
    const from = store.communityPeek('players')?.[mc]?.name || shop.walletOf(mc)?.nick || line(body.nick, 16) || mc.slice(0, 8);
    // (the player's launcher asks for everything again: within seconds with Znajomi on, else at its next look)
    const tell = () => (shop.told(mc, now), chat.nudge([mc]));
    if (body.pass !== undefined) {
      const gone = battlepass.take(mc, Number(body.pass));
      if (!gone) return h.fail(res, 409, `${from} nie ma tego battle passa – odśwież stronę.`);
      tell();
      await log(`🏅 Zabrano „${gone.name}” graczowi \`${from}\` – odebrane już nagrody zostają`);
      return h.send(res, 200, { ok: true });
    }
    if (body.hammers !== undefined || body.plus !== undefined) {
      if (!/^[0-9a-f]{32}$/.test(mc)) return h.fail(res, 400, 'Najpierw sprawdź gracza.');
      if (body.plus === true) {
        const gone = await h.plus.take(mc);
        if (!gone) return h.fail(res, 409, `${from} nie ma teraz Hammer+.`);
        store.endPlus(mc);
        tell();
        await log(`💎 Zabrano Hammer+ graczowi \`${from}\` – miał(a) ${gone.until === 0 ? 'na zawsze' : `do ${limited.moment(gone.until * 1000)}`}`);
        return h.send(res, 200, { ok: true });
      }
      const has = shop.balanceOf(mc);
      const amount = body.hammers === 'all' ? has : Number(body.hammers);
      if (!has) return h.fail(res, 409, `${from} nie ma żadnych młotków.`);
      if (!Number.isInteger(amount) || amount < 1) return h.fail(res, 400, 'Wpisz, ile młotków zabrać – liczba całkowita od 1.');
      const done = shop.grant({ mc, name: from }, -Math.min(amount, has), { note: 'Zabrane przez zespół', now });
      tell();
      await log(`🔨 Zabrano ${number(-done.amount)} 🔨 graczowi \`${from}\` – zostało ${number(done.hammers)} 🔨`, { coin: true });
      return h.send(res, 200, { ok: true, taken: -done.amount, hammers: done.hammers });
    }
    const onCode = /^item\/([0-9a-f]{10})$/.exec(key)?.[1] ?? (/^[0-9a-f]{10}$/.test(String(body.item ?? '')) ? body.item : null);
    const title = EARNED_KEY.exec(key)?.[1];
    const name = onCode ? codes.findItem(onCode)?.name : (rewards().looks().find((t) => t.key === key) ?? rewards().seasonLooks().get(key))?.label;
    let gone = false;
    if (onCode) gone = codes.takeBack(onCode, mc);
    else {
      gone = shop.takeThing(mc, key);
      if (title && isEarned(key)) gone = titles.deny(title, mc, { now }) || gone;
    }
    if (!gone) return h.fail(res, 404, 'Ten gracz już tego nie ma – odśwież stronę.');
    titles.forget(mc);
    tell();
    await log(`🎀 Zabrano „${name ?? key}” graczowi \`${from}\``);
    return h.send(res, 200, { ok: true });
  }

  if (kind === 'pass' && method === 'POST') {
    const mc = String(body.mc ?? '');
    if (!/^[0-9a-f]{32}$/.test(mc)) return h.fail(res, 400, 'Najpierw sprawdź gracza.');
    const from = store.communityPeek('players')?.[mc]?.name || shop.walletOf(mc)?.nick || line(body.nick, 16) || mc.slice(0, 8);
    if (battlepass.nextFor(mc, now).full) return h.fail(res, 409, `${from} ma już battle passy na ${battlepass.AHEAD} sezony.`);
    const given = battlepass.grant({ mc, name: from }, { via: 'gift', now });
    shop.told(mc, now);
    chat.nudge([mc]);
    await log(`🏅 „${given.name}” za darmo dla gracza \`${from}\``);
    return h.send(res, 200, { ok: true, given });
  }

  // A word a player wrote on a thing (an engraving, a pet's name) taken off – the extra stays paid, they may write another.
  if (kind === 'words' && method === 'POST') {
    const mc = String(body.mc ?? '');
    const words = reforge.wipe(mc, String(body.key ?? ''));
    if (!words) return h.fail(res, 404, 'Tego napisu już nie ma – odśwież stronę.');
    const from = store.communityPeek('players')?.[mc]?.name || shop.walletOf(mc)?.nick || mc.slice(0, 8);
    await log(`🎀 Usunięto napis „${words}” gracza \`${from}\``);
    return h.send(res, 200, { ok: true });
  }

  if (kind === 'titles' && id) {
    if (method === 'POST' && sub === 'preview') return h.send(res, 200, titles.setRule(id, body, { now, dry: true }));
    if (method === 'POST' && sub === 'allow') {
      const mc = String(body.mc ?? '');
      if (!titles.deny(id, mc, { allow: true, now })) return h.fail(res, 404, 'Ten gracz może go już zdobyć.');
      return h.send(res, 200, { ok: true });
    }
    if (method === 'PUT') {
      const done = titles.setRule(id, body, { now });
      const r = done.row;
      await log(`🎀 Tytuł **${r.name}**: ${body.reset === true ? 'warunek jak na początku' : r.off ? 'nie można go już zdobyć' : `warunek „${r.how}”`} · ma go ${people(r.earned)}${done.lost ? ` (straciło: ${done.lost})` : ''}`);
      return h.send(res, 200, { change: { had: done.had, after: done.after, lost: done.lost, kept: done.kept }, ...overview(h, { owner, now }) });
    }
  }
  return h.fail(res, 404, 'Nie znaleziono');
}

module.exports = { handle, overview, playerJson, ownersOf };
