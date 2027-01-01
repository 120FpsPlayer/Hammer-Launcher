'use strict';

/**
 * /admin → „Hammer Boost” (the owner, 31 December): the prices of the three ways to buy, the free days, the codes he hands out and
 * whoever bought access. Everybody who may open the panel sees it; only the owner changes anything. Rules: src/web/boost.js, the
 * page: web/public/assets/admin-boost.js.
 *
 *   GET    boost                 { canEdit, settings, plans, stats, currency, limits }
 *   GET    boost/gifts           his codes, a page at a time (?q, ?page, ?limit)
 *   GET    boost/bought          the bought ones
 *   PUT    boost/settings        { on?, trialDays?, prices? { month?, sub?, year? } }
 *   POST   boost/keys            { code?, days, people, expiresAt?, note?, count? } – count: so many different codes at once (1–50)
 *   PUT    boost/keys/<code>     { note?, off?, blocked?, people?, expiresAt?, addDays?, forever?, freePlaces?, cancelSub? }
 *   DELETE boost/keys/<code>     a code of his: whoever has it loses the access it gave
 */

const boost = require('./boost');
const codes = require('./codes');
const paging = require('./paging');
const limited = require('./limited');

const MAX_AT_ONCE = 50;
const overview = (h, owner) => ({
  canEdit: owner, settings: boost.settings(), plans: boost.plansJson(h.currency()), stats: boost.stats(), currency: h.currency(), ready: h.paymentsReady(), test: h.paymentsTest(),
  limits: { days: boost.MAX_DAYS, people: boost.MAX_PEOPLE, atOnce: MAX_AT_ONCE, devices: boost.MAX_DEVICES },
});
const people = (n) => `${n} ${n === 1 ? 'osoba' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'osoby' : 'osób'}`;

/** src/web/admin.js hands over GET (before a body is read) and every change; arg: what stands after boost/. pay: src/web/boostpay.js */
async function handle(req, res, url, h, { arg, method, owner, log, user, pay }) {
  const ok = (body) => h.send(res, 200, body, { 'cache-control': 'no-store' });
  if (method === 'GET') {
    if (!arg) return ok(overview(h, owner));
    if (arg !== 'gifts' && arg !== 'bought') return h.fail(res, 404, 'Nie znaleziono');
    const kind = arg === 'gifts' ? 'gift' : 'bought';
    return ok(paging.pageOf(boost.allKeys().filter((k) => k.kind === kind), paging.params(url, { limit: 12 }), { text: (k) => [k.code, k.note, ...(k.orders ?? [])], row: (k) => boost.row(k) }));
  }
  if (!owner) return h.fail(res, 403, 'To może zrobić tylko właściciel serwera.');
  const body = method === 'DELETE' ? {} : Object((await h.jsonBody(req)) ?? {});
  if (method === 'PUT' && arg === 'settings') {
    const before = boost.settings();
    const s = boost.setSettings(body, h.currency());
    const said = [];
    for (const p of boost.PLANS) if (before.prices[p.id] !== s.prices[p.id]) said.push(`${p.name}: ${codes.money(before.prices[p.id], h.currency())} → **${codes.money(s.prices[p.id], h.currency())}**`);
    if (before.trialDays !== s.trialDays) said.push(s.trialDays ? `darmowa próba: **${boost.dayText(s.trialDays)}**` : 'darmowa próba **wyłączona**');
    if (before.on !== s.on) said.push(s.on ? 'sprzedaż **włączona**' : 'sprzedaż **wstrzymana**');
    if (said.length) await log(`🚀 Hammer Boost: ${said.join(', ')}`);
    return ok(overview(h, owner));
  }
  if (method === 'POST' && arg === 'keys') {
    const count = Number(body.count ?? 1);
    if (!Number.isInteger(count) || count < 1 || count > MAX_AT_ONCE) return h.fail(res, 400, `Ile kodów naraz: od 1 do ${MAX_AT_ONCE}.`);
    if (count > 1 && String(body.code ?? '').trim()) return h.fail(res, 400, 'Własny kod może być tylko jeden – zostaw pole puste, a wylosuję kody.');
    const made = Array.from({ length: count }, () => boost.addGift(count > 1 ? { ...body, people: 1 } : body, user.id));
    const one = made[0];
    await log(`🚀 Hammer Boost: ${count > 1 ? `${count} nowych kodów` : `nowy kod \`${one.code}\``} – dostęp ${one.days ? `na ${boost.dayText(one.days)}` : 'na zawsze'}, ${count > 1 ? 'każdy dla 1 osoby' : `dla: ${people(one.people)}`}${one.expiresAt ? `, do wpisania do ${limited.moment(one.expiresAt)}` : ''}${one.note ? ` (${one.note})` : ''}`);
    return ok({ ...overview(h, owner), made: made.map((k) => boost.row(k)) });
  }
  const code = /^keys\/(.+)$/.exec(arg ?? '')?.[1];
  if (code && method === 'PUT') {
    if (body.cancelSub === true) {
      await pay.setCancel(boost.keyOf(code), true, 'z panelu');
      return ok({ ...overview(h, owner), key: boost.row(boost.keyOf(code)) });
    }
    const key = boost.edit(code, body);
    const said = [];
    if (body.addDays) said.push(`dopisane ${boost.dayText(Number(body.addDays))}`);
    if (body.forever === true) said.push('dostęp na zawsze');
    if (body.off !== undefined) said.push(key.off ? 'nikt nowy go nie wpisze' : 'znowu można go wpisać');
    if (body.blocked !== undefined) said.push(key.blocked ? 'zablokowany' : 'odblokowany');
    if (body.freePlaces === true) said.push('komputery odłączone');
    if (body.people !== undefined) said.push(`dla: ${people(key.people)}`);
    if (said.length) await log(`🚀 Hammer Boost: kod \`${key.code}\` – ${said.join(', ')}`);
    return ok({ ...overview(h, owner), key: boost.row(key) });
  }
  if (code && method === 'DELETE') {
    const key = boost.remove(code);
    await log(`🚀 Hammer Boost: kod \`${key.code}\` usunięty${key.note ? ` (${key.note})` : ''}`);
    return ok(overview(h, owner));
  }
  return h.fail(res, 404, 'Nie znaleziono');
}

/** For Hammer AI (src/web/agentmore.js, dzial_panelu). */
function forAgent({ currency = 'pln' } = {}) {
  const s = boost.stats();
  const set = boost.settings();
  return {
    co_to: 'aplikacja Hammer Boost (FPS i ping do wszystkich gier) – dostęp za pieniądze albo na kod', kto_ma: `próba: ${s.trial}, kupione: ${s.bought}, subskrypcje: ${s.sub}, z kodu: ${s.gift}, po czasie: ${s.over}`,
    sprzedaz: set.on ? 'włączona' : 'wstrzymana', darmowe_dni: set.trialDays, ceny: Object.fromEntries(boost.plansJson(currency).map((p) => [p.name, `${p.text}${p.every ? ' / miesiąc' : ''}`])),
    gdzie: 'Panel admina → Hammer+ i płatności → Hammer Boost (zmienia tylko właściciel)',
  };
}

module.exports = { handle, overview, forAgent };
