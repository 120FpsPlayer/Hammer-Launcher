'use strict';

/**
 * /admin → „Hammer+” → „Oferty i subskrypcje” (Hammer Launcher's site): the owner's offers for real money and the
 * subscriptions people hold. Called from src/web/admin.js api() before it reads a JSON body (a picture is the raw body).
 *
 *   GET    offers                       → { offers, subs, stats, things, currency, minimum, max, maxThings, maxOffers,
 *                                          maxHammers, defaultColors, ready, webhook, canEdit } (src/web/offers.js adminJson)
 *   POST   offers                       { name, line, price, billing, plus, plusDays, hammers, things, icon, iconPic, iconBg,
 *                                          bannerPic, colors, badge, order, active, featured } → { offer, … the list }
 *   PUT    offers/<id>                  the same fields (only { active } / { featured }: a switch) → { offer, … }
 *   DELETE offers/<id>                  → { … the list } (running subscriptions keep running – Stripe has their price)
 *   PUT    offers/picture?kind=icon|banner   the body is the PNG / JPEG → { file, url, width, height }
 *   GET    subscriptions?q=&page=&limit= → { items (subscription rows), total, page, pages, limit, q } – every one,
 *                                      the newest first, searched by nick / account / offer (src/web/paging.js)
 *   POST   subscriptions/<id>/cancel    { now? } → { subscription, … } – at the end of the paid month, or at once
 *   POST   subscriptions/<id>/resume    → { subscription, … } – renews again (only before the paid month ends)
 *
 * Everyone on the panel may look; changes are the owner's only (prices are money – like the Hammer+ price list).
 */

const offers = require('./offers');
const paging = require('./paging');

const problem = (status, message) => Object.assign(new Error(message), { status });

/**
 * → true when the route was one of these (the answer is sent). ctx: { route, head, arg, method, owner, ownerOnly, log,
 * readBytes(req, limit, msg), user }; h: the website's helpers (send, fail, jsonBody, limited, currency, paymentsReady,
 * webhookReady, offerPay).
 */
async function handle(req, res, url, h, ctx) {
  const { head, arg, method, owner, ownerOnly, log } = ctx;
  if (head !== 'offers' && head !== 'subscriptions') return false;
  const currency = h.currency();
  const listJson = () => ({ ...offers.adminJson(currency), ready: Boolean(h.paymentsReady?.()), webhook: Boolean(h.webhookReady?.()), canEdit: owner });
  const send = (extra = {}) => (h.send(res, 200, { ...extra, ...listJson() }, { 'cache-control': 'no-store' }), true);

  if (head === 'offers') {
    if (method === 'GET' && !arg) return send();
    ownerOnly();
    if (arg === 'picture') {
      if (method !== 'PUT') throw problem(405, 'Niedozwolona metoda');
      if (h.limited(req, 'offer-picture', 20)) throw problem(429, 'Za dużo plików naraz – odczekaj minutę.');
      const kind = url.searchParams.get('kind') === 'banner' ? 'banner' : 'icon';
      const limit = offers.PICTURE_LIMITS[kind];
      const buffer = await ctx.readBytes(req, limit, kind === 'banner' ? 'Baner może mieć najwyżej 1,5 MB – panel sam go zmniejsza, wybierz go jeszcze raz.' : 'Ikona może mieć najwyżej 256 KB – panel sam ją zmniejsza, wybierz ją jeszcze raz.');
      h.send(res, 200, offers.savePicture(buffer, kind));
      return true;
    }
    const body = method === 'DELETE' ? {} : Object(await h.jsonBody(req));
    const what = (o) => `**${o.name}** – ${offers.givesText(offers.givesOf(o))} za ${offers.publicOffer(o, currency).text}${o.billing === 'month' ? ' / miesiąc' : ''}`;
    if (method === 'POST' && !arg) {
      const offer = offers.add(body, ctx.user.id, { currency });
      await log(`🎁 Nowa oferta ${what(offer)}${offer.active ? '' : ' (jeszcze nie w sprzedaży)'}`, { coin: true });
      return send({ offer: offers.adminRow(offer, currency) });
    }
    if (method === 'PUT' && arg) {
      const found = offers.find(arg);
      const before = found && { ...found }; // a copy: update() changes the very object find() gives
      const offer = offers.update(arg, body, { currency });
      const toggled = Object.keys(body).every((k) => k === 'active' || k === 'featured');
      if (toggled) {
        const bits = [];
        if (before && before.active !== offer.active) bits.push(offer.active ? 'w sprzedaży' : 'wycofana ze sprzedaży');
        if (before && before.featured !== offer.featured) bits.push(offer.featured ? 'na banerze Sklepu' : 'zdjęta z banera');
        if (bits.length) await log(`🎁 Oferta **${offer.name}** – ${bits.join(', ')}`);
      } else await log(`🎁 Oferta zmieniona: ${what(offer)}`, { coin: true });
      return send({ offer: offers.adminRow(offer, currency) });
    }
    if (method === 'DELETE' && arg) {
      const running = offers.allSubs().filter((s) => s.offer === arg && offers.live(s)).length;
      const gone = offers.remove(arg);
      if (!gone) throw problem(404, 'Nie ma takiej oferty – odśwież panel.');
      await log(`🗑️ Usunięto ofertę **${gone.name}**${running ? ` – subskrypcje (${running}) działają dalej, dopóki ktoś ich nie anuluje` : ''}`);
      return send();
    }
    throw problem(405, 'Niedozwolona metoda');
  }

  // subscriptions?q=&page=&limit= – the panel's list a page at a time, searched by nick (src/web/paging.js)
  if (method === 'GET' && !arg && paging.asked(url)) {
    const page = paging.pageOf(offers.allSubs(), paging.params(url, { limit: 25 }), { text: (s) => [s.nick, s.mc, s.name, s.promo, s.id], row: (s) => offers.subRow(s) });
    h.send(res, 200, page, { 'cache-control': 'no-store' });
    return true;
  }
  // subscriptions/<id>/cancel | resume
  if (method === 'GET' && !arg) return send();
  ownerOnly();
  const [id, action] = String(arg ?? '').split('/');
  if (method !== 'POST' || !id || !['cancel', 'resume'].includes(action)) throw problem(404, 'Nie znaleziono');
  if (!h.offerPay) throw problem(503, 'Płatności nie są połączone – spróbuj ponownie za chwilę.');
  const body = Object(await h.jsonBody(req));
  const sub = action === 'cancel' ? await h.offerPay.adminCancel(id, { now: body.now === true }) : await h.offerPay.adminResume(id);
  return send({ subscription: offers.subRow(sub) });
}

module.exports = { handle };
