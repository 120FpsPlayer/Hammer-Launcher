'use strict';

/**
 * Hammer Boost's requests (the app in hammer-boost/, src/main/access.js) and its payments – on the same Stripe account as everything
 * else here. Who may use the app is decided in src/web/boost.js. Every request names the computer in the header X-Boost-Device.
 *
 *   GET  /api/boost/access[?check=1]   what this computer has, and the three prices; check: its open payment pages and its
 *                                      subscription are read back from Stripe first (the app asks so while somebody is paying)
 *   POST /api/boost/trial              { startedAt? }  „Zacznij 3 dni za darmo”
 *   POST /api/boost/code               { code }        a code from the owner, or a bought one on another computer
 *   POST /api/boost/leave              „Odłącz ten komputer”
 *   POST /api/boost/checkout           { plan: 'month' | 'sub' | 'year', consent: true, requestId } → { url, order }
 *   POST /api/boost/subscription       { action: 'cancel' | 'resume' }
 *   POST /api/boost/verify             { sessionId }   the page /boost after Stripe (no computer: the session id is the proof)
 * Each of them answers with the whole state (boost.accessJson), so the app never has to ask twice. What the website says about a
 * payment is a 409, never a 5xx: the app takes any 5xx for „the website is not there” and goes on with what it knew.
 */

const crypto = require('node:crypto');
const store = require('./store');
const stripe = require('./stripe');
const offers = require('./offers');
const codes = require('./codes');
const consent = require('./consent');
const boost = require('./boost');

const PREFIX = '/api/boost/';
const problem = (status, message) => Object.assign(new Error(message), { status });
const DUE_EVERY_MS = 10 * 60_000;
const IDLE_EVERY_MS = 6 * 3600_000;
const PER_ROUND = 10;
const buyer = (device) => `boost:${device.slice(0, 16)}`;
const plDate = (ms) => new Date(ms).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' });

/** deps: { currency(), paymentsReady(), settle(order, session, opts), log(text), returnPath() } – src/web/server.js */
function create(deps) {
  const currency = () => deps.currency();
  const log = (text) => Promise.resolve().then(() => deps.log(text)).catch(() => null);
  const answer = (device) => boost.accessJson(device, { currency: currency(), ready: deps.paymentsReady() });

  // ───────────── Buying ─────────────
  async function checkout(device, body = {}) {
    if (body.consent !== true) throw problem(400, consent.REFUSED);
    if (!deps.paymentsReady()) throw problem(409, 'Płatności nie są jeszcze uruchomione. Nic nie zostało pobrane.');
    if (!boost.settings().on) throw problem(409, 'Sprzedaż jest teraz wstrzymana. Nic nie zostało pobrane.');
    const plan = boost.planOf(String(body.plan ?? ''));
    if (!plan) throw problem(400, 'Wybierz: 1 miesiąc, 1 rok albo subskrypcję.');
    const has = boost.accessOf(device);
    if (has.state === 'active' && has.until === 0) throw problem(409, 'Masz już dostęp na zawsze – nie musisz nic kupować.');
    if (boost.subLive(has.key) && !has.key.sub.cancelAt) throw problem(409, plan.every ? 'Masz już subskrypcję – odnawia się sama co miesiąc.' : 'Masz subskrypcję, która odnawia się co miesiąc. Najpierw ją anuluj, wtedy kupisz miesiąc albo rok.');
    if (boost.subLive(has.key) && plan.every) throw problem(409, 'Twoja subskrypcja jest anulowana, ale jeszcze działa. Zamiast kupować nową, kliknij „Wznów”.');
    const userId = buyer(device);
    const requestId = String(body.requestId ?? '').slice(0, 100) || crypto.randomUUID();
    const open = store.orderByRequest(userId, requestId);
    if (open?.status === 'pending' && open.url) return { url: open.url, order: open.id };
    const monthly = Boolean(plan.every);
    const name = `Hammer Boost – ${monthly ? 'subskrypcja' : plan.name}`;
    const order = store.createOrder({
      userId, kind: 'boost', amount: plan.price, currency: currency(), requestId, consentAt: Date.now(), boost: { plan: plan.id, device, monthly },
      items: [{ id: `boost:${plan.id}`, name, price: plan.price, quantity: 1, productId: null, variant: null, eta: 'Od razu po płatności' }],
    });
    try {
      const session = await stripe.createCheckout({
        order, user: { id: userId }, currency: order.currency, idempotencyKey: `hs-${order.id}`, returnPath: deps.returnPath(), monthly, metadata: { app: 'boost' },
        lines: [{ name, amount: order.amount, quantity: 1, description: monthly ? 'Dostęp do Hammer Boost – płatność co miesiąc, dopóki nie anulujesz (w aplikacji: Ustawienia → Dostęp).' : `Dostęp do Hammer Boost na ${plan.name.replace('1 ', '')} – nic nie odnawia się samo.` }],
        message: consent.withNote(monthly ? 'Subskrypcja odnawia się co miesiąc. Anulujesz ją w każdej chwili w Hammer Boost – działa wtedy do końca opłaconego miesiąca.' : 'Hammer Boost odblokuje się na Twoim komputerze sam, zaraz po płatności.'),
      });
      store.updateOrder(order.id, { stripe_id: session.id, url: session.url });
      return { url: session.url, order: order.id };
    } catch (err) {
      store.updateOrder(order.id, { status: 'failed', note: err.message });
      console.warn(`[web] płatność ${order.id}:`, err.message);
      throw problem(409, err.status === 401 ? 'Płatności nie są jeszcze poprawnie skonfigurowane – napisz do nas na Discordzie.' : 'Nie udało się otworzyć strony płatności. Spróbuj ponownie.');
    }
  }

  // ───────────── Paid ─────────────
  const priceOf = (sub, inv) => codes.money(Number(inv.amount_paid) || sub.amount, sub.currency);
  function creditOne(key, inv) {
    const out = boost.creditInvoice(key, inv);
    if (out) log(out.first ? `🚀 Hammer Boost: nowa subskrypcja – ${priceOf(key.sub, inv)} / miesiąc (kod \`${key.code}\`)` : `🚀 Hammer Boost: subskrypcja odnowiona – ${key.sub.payments}. miesiąc, ${priceOf(key.sub, inv)} (kod \`${key.code}\`)`);
    return out;
  }
  /** One subscription read back from Stripe: its state and every paid month not written down yet. */
  async function syncSub(key, now = Date.now()) {
    const [stripeSub, invoices] = await Promise.all([stripe.getSubscription(key.sub.id), stripe.paidInvoices(key.sub.id)]);
    const was = [offers.live(key.sub), Boolean(key.sub.cancelAt)];
    offers.applyStripeSub(key.sub, stripeSub, now);
    let credited = 0;
    for (const inv of [...invoices].sort((a, b) => (a.created ?? 0) - (b.created ?? 0))) if (creditOne(key, inv)) credited += 1;
    said(key, was);
    return credited;
  }
  /** A change of a subscription, told once. was: [live, cancelled] before it. */
  function said(key, [wasLive, wasCancel], now = Date.now()) {
    const sub = key.sub;
    if (wasLive && !offers.live(sub)) log(`🚀 Hammer Boost: subskrypcja zakończona (kod \`${key.code}\`) – opłaconych miesięcy: ${sub.payments ?? 0}`);
    else if (wasCancel !== Boolean(sub.cancelAt) && !(sub.quietUntil > now)) log(sub.cancelAt ? `🚀 Hammer Boost: subskrypcja anulowana (kod \`${key.code}\`) – działa do ${plDate(sub.periodEnd)}` : `🚀 Hammer Boost: subskrypcja wznowiona (kod \`${key.code}\`)`);
  }
  /** server.js settle, once per order. */
  async function afterPaid(order, session) {
    if (order?.kind !== 'boost') return;
    if (!order.boost?.monthly) {
      const out = boost.creditOrder(order);
      if (!out) return;
      store.updateOrder(order.id, { boost: { ...order.boost, code: out.key.code, until: out.key.until } });
      log(`🚀 Hammer Boost: **${boost.planOf(order.boost.plan)?.name ?? '?'}** za ${codes.money(order.amount, order.currency)} (kod \`${out.key.code}\`, działa do ${plDate(out.key.until)})`);
      return;
    }
    const subId = typeof session?.subscription === 'string' ? session.subscription : session?.subscription?.id;
    if (!subId) {
      log(`⚠️ Hammer Boost: subskrypcja z zamówienia \`${order.id}\` – Stripe nie podał jej numeru. Sprawdź ją w panelu Stripe.`);
      return;
    }
    const key = boost.startSub(subId, order);
    store.updateOrder(order.id, { subscription: subId, boost: { ...order.boost, code: key.code } });
    try {
      await syncSub(key);
      store.updateOrder(order.id, { boost: { ...order.boost, code: key.code, until: key.until } });
    } catch (err) {
      key.sub.checkedAt = 0; // the next round asks again
      console.warn(`[web] subskrypcja ${subId}:`, err.message);
    }
  }

  // ───────────── Stripe's notices ─────────────
  /** → true when it was about a subscription of Hammer Boost. */
  async function onEvent(event) {
    const type = event?.type ?? '';
    const obj = event?.data?.object ?? {};
    if (type.startsWith('invoice.')) {
      const subId = offers.invoiceSub(obj);
      const key = boost.subKey(subId);
      if (key) {
        if ((type === 'invoice.paid' || type === 'invoice.payment_succeeded') && obj.status === 'paid') creditOne(key, obj);
        if (type === 'invoice.payment_failed' && key.sub.payments) log(`⚠️ Hammer Boost: płatność za subskrypcję nie przeszła (kod \`${key.code}\`) – Stripe spróbuje ponownie. Dostęp działa jeszcze do ${plDate(key.until)}.`);
        return true;
      }
      // before the payment page's own notice: the first order is settled from its page, which starts the subscription
      const order = subId ? store.getOrder(offers.invoiceMeta(obj).order_id ?? '') : null;
      if (order?.kind !== 'boost') return false;
      if (order.status === 'pending' && order.stripe_id) await deps.settle(order, await stripe.getCheckout(order.stripe_id), { fresh: true });
      return true;
    }
    if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
      const key = boost.subKey(obj.id);
      if (!key) return false;
      const was = [offers.live(key.sub), Boolean(key.sub.cancelAt)];
      offers.applyStripeSub(key.sub, obj);
      said(key, was);
      return true;
    }
    return false;
  }
  /** Every few minutes, also without any webhook: the subscriptions whose month ended are read back. */
  async function recheck(now = Date.now()) {
    if (!deps.paymentsReady()) return 0;
    const due = boost.allKeys().filter((k) => boost.subLive(k) && now - (k.sub.checkedAt ?? 0) >= (k.sub.periodEnd && now >= k.sub.periodEnd - 5 * 60_000 ? DUE_EVERY_MS : IDLE_EVERY_MS)).slice(0, PER_ROUND);
    let credited = 0;
    for (const key of due) {
      try {
        credited += await syncSub(key, now);
      } catch (err) {
        key.sub.checkedAt = now;
        console.warn(`[web] subskrypcja ${key.sub.id}:`, err.message);
      }
    }
    return credited;
  }
  /** The app while somebody pays: this computer's payment pages of the last hour, and its subscription. */
  async function checkDevice(device, now = Date.now()) {
    if (!deps.paymentsReady()) return;
    const open = store.ordersOf(buyer(device)).filter((o) => o.kind === 'boost' && o.boost?.device === device && o.status === 'pending' && o.stripe_id && now - o.created * 1000 <= 3600_000).reverse().sort((a, b) => b.created - a.created).slice(0, 3);
    for (const order of open) {
      const session = await stripe.getCheckout(order.stripe_id).catch(() => null);
      if (session) await deps.settle(store.getOrder(order.id), session, { fresh: true });
    }
    const { key } = boost.accessOf(device, now);
    if (boost.subLive(key) && now - (key.sub.checkedAt ?? 0) >= 30_000) await syncSub(key, now).catch(() => 0);
  }

  // ───────────── Cancel / resume ─────────────
  async function setCancel(key, cancel, by) {
    const sub = key?.sub;
    if (!sub || !offers.live(sub)) throw problem(409, 'Nie masz teraz żadnej subskrypcji.');
    if (cancel === Boolean(sub.cancelAt)) return;
    if (!cancel && sub.periodEnd && sub.periodEnd <= Date.now()) throw problem(409, 'Opłacony miesiąc już minął – kup dostęp od nowa.');
    let stripeSub;
    try {
      stripeSub = await stripe.setCancelAtPeriodEnd(sub.id, cancel);
    } catch (err) {
      console.warn(`[web] subskrypcja ${sub.id}:`, err.message);
      throw problem(409, 'Stripe teraz nie odpowiada – spróbuj ponownie za chwilę.');
    }
    sub.quietUntil = Date.now() + 10 * 60_000;
    offers.applyStripeSub(sub, stripeSub);
    log(cancel ? `🚀 Hammer Boost: subskrypcja anulowana ${by} (kod \`${key.code}\`) – działa do ${plDate(sub.periodEnd)}, nic więcej nie zostanie pobrane` : `🚀 Hammer Boost: subskrypcja wznowiona ${by} (kod \`${key.code}\`)`);
  }

  // ───────────── The page after Stripe ─────────────
  async function verify(body = {}) {
    const order = typeof body.sessionId === 'string' && body.sessionId ? store.orderByStripe(body.sessionId.slice(0, 200)) : null;
    if (order?.kind !== 'boost') throw problem(404, 'Nie znaleziono tej płatności.');
    const say = (o) => ({ paid: o.status === 'paid', status: o.status, plan: boost.planOf(o.boost?.plan)?.name ?? '', monthly: Boolean(o.boost?.monthly), code: o.status === 'paid' ? o.boost?.code ?? null : null, until: o.boost?.until ?? null });
    if (order.status === 'paid') return say(order);
    if (!deps.paymentsReady()) throw problem(409, 'Płatności są teraz niedostępne.');
    const session = await stripe.getCheckout(order.stripe_id).catch(() => null);
    if (!session) throw problem(409, 'Brak połączenia ze Stripe. Spróbuj ponownie za chwilę.');
    await deps.settle(order, session, { fresh: true });
    return say(store.getOrder(order.id));
  }

  // ───────────── Requests ─────────────
  /** Limits per address and minute: a school or a mobile network shares one. */
  const LIMITS = { access: 120, trial: 20, code: 15, leave: 20, checkout: 20, subscription: 20, verify: 30 };
  async function api(req, res, url, h) {
    const route = url.pathname.slice(PREFIX.length).replace(/\/$/, '');
    if (!Object.hasOwn(LIMITS, route)) return h.fail(res, 404, 'Nie znaleziono');
    if (req.method !== (route === 'access' ? 'GET' : 'POST')) return h.fail(res, 405, 'Niedozwolona metoda');
    if (h.limited(req, `boost-${route}`, LIMITS[route])) return h.fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
    const body = req.method === 'POST' ? Object((await h.jsonBody(req)) ?? {}) : {};
    const ok = (data) => h.send(res, 200, data, { 'cache-control': 'no-store' });
    if (route === 'verify') return ok(await verify(body));
    const device = String(req.headers['x-boost-device'] ?? '');
    if (!boost.isDevice(device)) return h.fail(res, 400, 'Zaktualizuj Hammer Boost i spróbuj ponownie.');
    if (route === 'access') {
      if (url.searchParams.get('check') === '1') await checkDevice(device);
      const version = /Hammer-Boost\/(\d{1,3}\.\d{1,3}\.\d{1,3})/.exec(String(req.headers['user-agent'] ?? ''))?.[1] ?? null;
      if (boost.accessOf(device).state !== 'new') boost.touch(device, Date.now(), version);
      return ok(answer(device));
    }
    if (route === 'trial') {
      boost.startTrial(device, { startedAt: Number(body.startedAt) || null });
      return ok(answer(device));
    }
    if (route === 'code') {
      const got = boost.redeem(device, body.code);
      if (!got.already && boost.personal(got.key)) log( // (a code for a hundred people says nothing each time – the panel counts them)
        `🚀 Hammer Boost: wpisany kod \`${got.key.code}\`${got.key.note ? ` (${got.key.note})` : ''} – dostęp ${got.until === 0 ? 'na zawsze' : `do ${plDate(got.until)}`}`);
      return ok({ ...answer(device), entered: { code: got.key.code, already: Boolean(got.already) } });
    }
    if (route === 'leave') {
      boost.leave(device);
      return ok(answer(device));
    }
    if (route === 'checkout') return ok(await checkout(device, body));
    if (body.action !== 'cancel' && body.action !== 'resume') throw problem(400, 'Co zrobić z subskrypcją: anulować albo wznowić.');
    await setCancel(boost.accessOf(device).key, body.action === 'cancel', 'w aplikacji');
    return ok(answer(device));
  }

  return { api, checkout, afterPaid, onEvent, recheck, checkDevice, setCancel, verify };
}

module.exports = { PREFIX, create };
