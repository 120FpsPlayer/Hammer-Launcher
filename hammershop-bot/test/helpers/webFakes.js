'use strict';

/** Fake Discord + Stripe APIs for the tests (one local HTTP server), and the env that points the site at them. */

const http = require('node:http');

function startFakes() {
  const state = { sessions: new Map(), created: 0, user: { id: '111222333444555666', username: 'tester', global_name: 'Tester', avatar: null }, lastCheckout: null, subs: new Map(), invoices: [], calls: [] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const json = (code, obj) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      if (url.pathname === '/discord/authorize') {
        // Discord's consent screen, skipped: straight back to the site with a good code.
        res.writeHead(302, { location: `${state.siteBase}/api/shop/auth/callback?code=good&state=${url.searchParams.get('state')}` });
        return res.end();
      }
      if (url.pathname === '/discord/oauth2/token' && req.method === 'POST') {
        const p = new URLSearchParams(body);
        if (p.get('code') === 'down') return json(503, { message: 'upstream connect error' }); // Discord itself is having a bad day
        return p.get('code') === 'good' ? json(200, { access_token: 'tok', token_type: 'Bearer' }) : json(400, { error: 'invalid_grant' });
      }
      if (url.pathname === '/discord/users/@me') return req.headers.authorization === 'Bearer tok' ? json(200, state.user) : json(401, {});
      if (url.pathname === '/stripe/v1/checkout/sessions' && req.method === 'POST') {
        if (req.headers.authorization !== 'Bearer sk_test_fake') return json(401, { error: { message: 'Invalid API Key' } });
        const p = new URLSearchParams(body);
        state.lastCheckout = p;
        const key = req.headers['idempotency-key'];
        const existing = [...state.sessions.values()].find((s) => s.key === key);
        if (existing) return json(200, existing);
        state.created += 1;
        let amount = 0;
        for (let i = 0; p.has(`line_items[${i}][quantity]`); i++) amount += Number(p.get(`line_items[${i}][quantity]`)) * Number(p.get(`line_items[${i}][price_data][unit_amount]`));
        const id = `cs_test_${state.created}`;
        const metadata = {};
        for (const [k, v] of p) {
          const mk = /^metadata\[(.+)\]$/.exec(k);
          if (mk) metadata[mk[1]] = v;
        }
        const s = { id, key, url: `https://checkout.stripe.com/c/pay/${id}`, mode: p.get('mode') ?? 'payment', status: 'open', payment_status: 'unpaid', amount_total: amount, currency: p.get('line_items[0][price_data][currency]'), metadata };
        state.sessions.set(id, s);
        return json(200, s);
      }
      // Closing a payment page: only an open one – as Stripe answers.
      const xm = url.pathname.match(/^\/stripe\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
      if (xm && req.method === 'POST') {
        const s = state.sessions.get(decodeURIComponent(xm[1]));
        if (!s) return json(404, { error: { message: 'No such session' } });
        if (s.status !== 'open') return json(400, { error: { message: `Only Checkout Sessions with a status in ["open"] can be expired. This Checkout Session has a status of ${s.status}.` } });
        return json(200, Object.assign(s, { status: 'expired', url: null }));
      }
      const m = url.pathname.match(/^\/stripe\/v1\/checkout\/sessions\/(.+)$/);
      if (m && req.method === 'GET') {
        const s = state.sessions.get(decodeURIComponent(m[1]));
        return s ? json(200, s) : json(404, { error: { message: 'No such session' } });
      }
      // ── Subscriptions and their invoices (an offer paid every month) ──
      const sm = url.pathname.match(/^\/stripe\/v1\/subscriptions\/(.+)$/);
      if (sm) {
        state.calls.push(`${req.method} subscriptions`);
        const sub = state.subs.get(decodeURIComponent(sm[1]));
        if (!sub) return json(404, { error: { message: 'No such subscription' } });
        if (req.method === 'POST') {
          const p = new URLSearchParams(body);
          if (p.has('cancel_at_period_end')) sub.cancel_at_period_end = p.get('cancel_at_period_end') === 'true';
        }
        if (req.method === 'DELETE') Object.assign(sub, { status: 'canceled', canceled_at: Math.floor(Date.now() / 1000), ended_at: Math.floor(Date.now() / 1000) });
        return json(200, sub);
      }
      if (url.pathname === '/stripe/v1/invoices' && req.method === 'GET') {
        state.calls.push('GET invoices');
        const subId = url.searchParams.get('subscription');
        const status = url.searchParams.get('status');
        const list = state.invoices.filter((i) => i.parent.subscription_details.subscription === subId && (!status || i.status === status)).reverse(); // newest first, as Stripe lists them
        return json(200, { data: list.slice(0, Number(url.searchParams.get('limit')) || 10) });
      }
      if (url.pathname === '/webhook' && req.method === 'POST') {
        state.notices = [...(state.notices ?? []), JSON.parse(body)];
        res.writeHead(204);
        return res.end();
      }
      json(404, {});
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      const DAY = 86_400;
      // A subscription's invoice in the newer API shape (parent.subscription_details), paid or not.
      const invoice = (sub, { paid = true, start, end }) => {
        const inv = {
          id: `in_test_${state.invoices.length + 1}`, object: 'invoice', status: paid ? 'paid' : 'open', amount_paid: paid ? sub.amount : 0, amount_due: sub.amount, currency: sub.currency, created: start,
          parent: { type: 'subscription_details', subscription_details: { subscription: sub.id, metadata: sub.metadata } },
          lines: { data: [{ period: { start, end } }] },
        };
        state.invoices.push(inv);
        return inv;
      };
      // pay(id, extra): extra – more of the session as Stripe has it once paid, e.g. { customer_details: { email } }. A
      // subscription's page (mode: subscription) also starts the subscription and its first paid invoice.
      const pay = (id, extra = {}) => {
        const s = state.sessions.get(id);
        if (s.mode === 'subscription' && !s.subscription) {
          const now = Math.floor(Date.now() / 1000);
          const sub = { id: `sub_test_${state.subs.size + 1}`, object: 'subscription', status: 'active', cancel_at_period_end: false, metadata: s.metadata, amount: s.amount_total, currency: s.currency, items: { data: [{ current_period_start: now, current_period_end: now + 30 * DAY }] } };
          state.subs.set(sub.id, sub);
          const inv = invoice(sub, { start: now, end: now + 30 * DAY });
          Object.assign(s, { subscription: sub.id, invoice: inv.id });
        }
        return Object.assign(s, { status: 'complete', payment_status: 'paid' }, extra);
      };
      // renew(subId, { paid }): the next month – a new invoice (paid, or open after a failed card) and the period moves on.
      const renew = (subId, { paid = true } = {}) => {
        const sub = state.subs.get(subId);
        const item = sub.items.data[0];
        const start = item.current_period_end;
        const inv = invoice(sub, { paid, start, end: start + 30 * DAY });
        if (paid) Object.assign(item, { current_period_start: start, current_period_end: start + 30 * DAY });
        sub.status = paid ? 'active' : 'past_due';
        return inv;
      };
      resolve({ server, base, state, pay, renew });
    }),
  );
}

/** Points the bot's website settings (env.web, env.stripeKey) at the fakes. */
function useFakes(env, base, site, extra = {}) {
  Object.assign(env.web, {
    enabled: true,
    publicUrl: site,
    clientId: '123',
    clientSecret: 'secret',
    stripeWebhookSecret: 'whsec_test',
    invite: 'https://discord.gg/hammershop',
    discordApi: `${base}/discord`,
    discordAuthorize: `${base}/discord/authorize`,
    stripeApi: `${base}/stripe/v1`,
    ...extra,
  });
  env.stripeKey = 'sk_test_fake';
}

module.exports = { startFakes, useFakes };
