'use strict';

/** Website payments – Stripe Checkout through the REST API: create a payment page, read it back, check webhook signatures. */

const crypto = require('node:crypto');
const { env } = require('../env');

const web = () => env.web;

/** Stripe wants form encoding with brackets: line_items[0][price_data][currency]=eur … */
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function call(method, path, body = null, { idempotencyKey } = {}) {
  const res = await fetch(`${web().stripeApi}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.stripeKey}`,
      ...(body && { 'content-type': 'application/x-www-form-urlencoded' }),
      ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
    },
    body: body ? form(body).toString() : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || `Stripe odpowiedział ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * A Checkout Session for an order. lines: [{ name, amount (cents, each), quantity, description? }]. returnPath: the page
 * Stripe sends the buyer back to ('/' the store, the Hammer+ page for Hammer+); message: the line under the Pay button.
 * monthly: a subscription instead of one payment – the lines' prices come back every month (Stripe's own price made
 * inline, so the price the buyer saw, a code's discount included, stays for as long as the subscription runs); its
 * metadata is also put on the subscription, so every later invoice still says which order (and account) it is for.
 * Returns { id, url }.
 */
function createCheckout({ order, user, lines, currency, idempotencyKey, returnPath = '/', message = null, monthly = false, metadata = {}, until = null }) {
  const back = `${web().publicUrl}${returnPath}`; // "<site>/" – the store, "<site>/hammer-plus" – Hammer+
  const meta = { order_id: order.id, user_id: user.id, kind: order.kind, ...metadata };
  return call(
    'POST',
    '/checkout/sessions',
    {
      mode: monthly ? 'subscription' : 'payment',
      ...(!monthly && { submit_type: 'pay' }), // (Stripe takes no submit_type on a subscription's page)
      locale: 'pl', // Stripe's own page in Polish too
      // message: the line under the Pay button – null = the shop's own, '' = none.
      ...(message === '' ? {} : { custom_text: { submit: { message: message ?? 'Zaraz po płatności Twoje zamówienie otworzy się w prywatnym tickecie na Discordzie HammerShop – produkty z dostawą natychmiastową dostarczymy tam i w wiadomości prywatnej.' } } }),
      success_url: `${back}?payment=return&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${back}?payment=cancelled`,
      client_reference_id: user.id,
      line_items: lines.map((l) => ({
        quantity: l.quantity,
        price_data: { currency, unit_amount: l.amount, ...(monthly && { recurring: { interval: 'month' } }), product_data: { name: l.name, ...(l.description && { description: l.description }) } },
      })),
      metadata: meta,
      ...(monthly ? { subscription_data: { metadata: meta } } : { payment_intent_data: { metadata: meta } }),
      // the link works for an hour – until (ms): not past this moment, as far as Stripe allows (half an hour at least)
      expires_at: Math.floor(Date.now() / 1000) + (until ? Math.min(3600, Math.max(1860, Math.floor((until - Date.now()) / 1000))) : 3600),
    },
    { idempotencyKey },
  );
}

/** Closes an open payment page: nobody can pay on it any more. A page that was paid (or ran out) meanwhile is refused with an error. */
const expireCheckout = (id) => call('POST', `/checkout/sessions/${encodeURIComponent(id)}/expire`);
const getCheckout = (id) => call('GET', `/checkout/sessions/${encodeURIComponent(id)}`);

// ── Subscriptions (an offer paid every month – src/web/offerpay.js) ──
const getSubscription = (id) => call('GET', `/subscriptions/${encodeURIComponent(id)}`);
/** cancel_at_period_end: true – it runs to the end of the paid month and stops; false – it renews again. */
const setCancelAtPeriodEnd = (id, cancel) => call('POST', `/subscriptions/${encodeURIComponent(id)}`, { cancel_at_period_end: cancel ? 'true' : 'false' });
/** Ends it at once (the owner's „Zakończ teraz” in the panel) – no refund here, that is done in Stripe's own dashboard. */
const cancelSubscription = (id) => call('DELETE', `/subscriptions/${encodeURIComponent(id)}`);
/** The subscription's paid invoices, newest first (at most `limit`). */
const paidInvoices = (id, limit = 12) => call('GET', `/invoices?${new URLSearchParams({ subscription: id, status: 'paid', limit: String(limit) })}`).then((r) => (Array.isArray(r?.data) ? r.data : []));

/** Checks the Stripe-Signature header (HMAC-SHA256 of "t.body"), 5 minutes tolerance. Returns the event or throws. */
function verifyWebhook(rawBody, header, secret = web().stripeWebhookSecret, now = Date.now()) {
  if (!secret) throw new Error('Brak STRIPE_WEBHOOK_SECRET');
  const parts = Object.fromEntries(String(header ?? '').split(',').map((p) => p.split('=').map((x) => x.trim())));
  const sigs = String(header ?? '').split(',').filter((p) => p.trim().startsWith('v1=')).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) throw new Error('Zły nagłówek podpisu');
  if (Math.abs(now / 1000 - t) > 300) throw new Error('Podpis jest za stary');
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const ok = sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  if (!ok) throw new Error('Podpis się nie zgadza');
  return JSON.parse(rawBody);
}

module.exports = { createCheckout, expireCheckout, getCheckout, getSubscription, setCancelAtPeriodEnd, cancelSubscription, paidInvoices, verifyWebhook, form };
