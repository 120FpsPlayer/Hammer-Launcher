'use strict';

/**
 * Paying for Hammer+ and the offers straight from the launcher's Sklep (the website's side – the launcher calls
 * src/web/launcher.js → shop/checkout, shop/promo, shop/subscription), and keeping the monthly subscriptions in step
 * with Stripe. The rules of the offers themselves are in src/web/offers.js; the packs of młotki stay in server.js.
 *
 *   checkout(who, { plan | offer, requestId, promo? }) → { url, order }   who: the launcher's session { mc, name }
 *     – a Hammer+ plan: an order of kind 'plus' for 'mc:<uuid>' (no Discord account: no DM, no role – the launcher picks
 *       the code up by itself, GET /api/launcher/plus with the account's Minecraft sign-in);
 *     – an offer: an order of kind 'offer'; a monthly one opens Stripe's page in subscription mode.
 *   afterPaid(order, session) – the first payment (server.js settle): a one-time offer is handed out, a subscription
 *     is written down and its paid invoices credited.
 *   onEvent(event) – Stripe's webhook: invoice.paid / invoice.payment_succeeded (a month paid), invoice.payment_failed,
 *     customer.subscription.updated / .deleted. → true when it was one of these
 *   recheck(now) – every few minutes (no webhook needed): subscriptions whose month ended, or not looked at for hours,
 *     are read back from Stripe; each paid invoice is credited once (offers.creditInvoice keeps the invoice ids).
 *   subscription(who, { id, action: 'cancel' | 'resume' }) – the player's „Anuluj subskrypcję” / „Wznów”.
 *   extra(who) – what the launcher's shop state gets beside the wallet: plans, offers, subscriptions, plusUntil.
 *   promo(who, code) – one code for everything in „Hammer+ i młotki”: the packs, the plans and the offers it works on.
 */

const crypto = require('node:crypto');
const store = require('./store');
const stripe = require('./stripe');
const codes = require('./codes');
const shop = require('./shop');
const offers = require('./offers');
const consent = require('./consent');
const battlepass = require('./battlepass');

const problem = (status, message) => Object.assign(new Error(message), { status });
const PROMO_LABEL = 16; // what the launcher keeps of a code's label (hammer-launcher/src/main/hammers.js cleanPromo)
const DUE_EVERY_MS = 10 * 60_000; // a subscription whose month ended: asked at most this often until the payment is in
const IDLE_EVERY_MS = 6 * 3600_000; // any other running one: this often
const PER_ROUND = 10;
const DAY_MS = 86_400_000;
const plDate = (ms) => new Date(ms).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' });
// What the site says about a payment is a 409, never a 5xx: a launcher reads any 5xx as „the website is not there” and tells
// the player to check their internet (the same in src/web/serveraddress.js).
const payFailed = (err) =>
  Object.assign(new Error(err.status === 401 ? 'Płatności nie są jeszcze poprawnie skonfigurowane – napisz do nas na Discordzie.' : 'Nie udało się otworzyć strony płatności. Spróbuj ponownie.'), { status: 409 });

/**
 * deps: { currency(), paymentsReady(), plansOnSale(), settle(order, session, opts), freeCode(userId, code) – the buyer's own
 * open payment pages with that code are closed (server.js), plus() → hooks.plus ({ ready, give, until }),
 * paidXp({ mc, nick }, grosze) – XP in the season for money paid (server.js), log(text, opts) – the team's log line and the „Dziennik zmian”, returnPath() – the page Stripe sends the buyer back to }
 */
function create(deps) {
  const currency = () => deps.currency();
  const log = (text) => Promise.resolve().then(() => deps.log(text, { coin: true })).catch(() => null);
  const give = (args) => {
    const plus = deps.plus();
    if (!plus?.give) throw new Error('bot nie jest połączony z Discordem – wydaj Hammer+ ręcznie');
    return plus.give(args);
  };
  const until = (mc) => deps.plus()?.until?.(mc) ?? null;
  /**
   * Hammer+ in what was paid, and the bot does not know its server yet (Discord did not answer at the first start): the
   * whole payment waits, not credited – the next round (recheck) hands it out. Credited without its Hammer+ it would never
   * have been tried again.
   */
  const mustWait = (gives) => Boolean(gives?.plus) && deps.plus()?.ready?.() === false;

  /** A promo / creator code for one product (what: 'plus' | 'offer') → promo for the order, or the refusal thrown. */
  async function promoOf(codeRaw, product, who, what) {
    if (!String(codeRaw ?? '').trim()) return null;
    await deps.freeCode?.(`mc:${who.mc}`, codeRaw);
    const q = codes.quote(codeRaw, product, `mc:${who.mc}`, { currency: currency(), mc: who.mc, what, buying: true });
    if (q.error) throw problem(409, `${q.error} Nic nie zostało pobrane.`);
    return { code: q.code, discount: q.discount, kind: q.promo.kind, label: q.label, ...(q.creator && { creator: q.creator }) };
  }

  /** The same click twice (a double click) → the same payment page. */
  function again(userId, body) {
    const requestId = String(body.requestId ?? '').slice(0, 100) || crypto.randomUUID();
    const open = store.orderByRequest(userId, requestId);
    return { requestId, open: open?.status === 'pending' && open.url ? { url: open.url, order: open.id } : null };
  }

  async function openPage(order, { name, description, message, monthly = false, metadata = {}, until = null }) {
    try {
      const session = await stripe.createCheckout({
        order, user: { id: order.userId }, currency: order.currency, idempotencyKey: `hs-${order.id}`, returnPath: deps.returnPath(), monthly, metadata, until,
        lines: [{ name: name.slice(0, 200), amount: order.amount, quantity: 1, description: description.slice(0, 500) }],
        message: consent.withNote(message), // „Produkt cyfrowy … zwrotów nie ma (regulamin §8).” first
      });
      store.updateOrder(order.id, { stripe_id: session.id, url: session.url });
      return { url: session.url, order: order.id };
    } catch (err) {
      store.updateOrder(order.id, { status: 'failed', note: err.message });
      console.warn(`[web] płatność ${order.id}:`, err.message);
      throw payFailed(err);
    }
  }

  /** Hammer+ for the account signed in to the launcher. */
  async function checkoutPlan(who, body) {
    if (!deps.plansOnSale()) throw problem(409, 'Hammer+ nie jest teraz w sprzedaży. Nic nie zostało pobrane.');
    const plan = store.plusPlans().find((p) => p.id === String(body.plan ?? ''));
    if (!plan) throw problem(400, 'Nie ma już takiego planu Hammer+ – odśwież Sklep i wybierz ponownie.');
    if (until(who.mc) === 0) throw problem(409, `Konto ${who.name} ma już Hammer+ na zawsze – nie musisz go kupować ponownie. Nic nie zostało pobrane.`);
    const userId = `mc:${who.mc}`;
    const { requestId, open } = again(userId, body);
    if (open) return open;
    const promo = await promoOf(body.promo, plan, who, 'plus');
    const amount = plan.price - (promo?.discount ?? 0);
    const nick = String(who.name ?? '').slice(0, 16);
    const name = `${plan.name} – ${nick}`;
    const items = [{ id: `plus:${plan.id}`, name, price: amount, quantity: 1, productId: null, variant: null, eta: 'Od razu po płatności' }];
    const order = store.createOrder({ userId, kind: 'plus', items, amount, currency: currency(), requestId, plus: { plan: plan.id, days: plan.days, mc: who.mc, nick, from: 'launcher' }, promo, consentAt: Date.now() });
    const promoLine = promo ? `Kod ${promo.code}: ${promo.label} (cena bez kodu ${codes.money(plan.price, currency())}) · ` : '';
    return openPage(order, {
      name,
      description: `${promoLine}Hammer+ ${plan.days ? `na ${plan.days} dni` : 'na zawsze'} dla konta Minecraft ${nick} – Hammer Launcher włączy go sam zaraz po płatności.`,
      message: 'Hammer+ włączy się w Hammer Launcherze sam – zaraz po płatności, na koncie, na którym jesteś zalogowany.',
    });
  }

  /** An offer – one payment, or a subscription paid every month. */
  async function checkoutOffer(who, body) {
    if (!deps.paymentsReady()) throw problem(409, 'Płatności nie są jeszcze uruchomione. Nic nie zostało pobrane.');
    const offer = offers.find(body.offer);
    if (!offer?.active) throw problem(400, 'Tej oferty nie ma już w Sklepie – odśwież Sklep.');
    const late = offers.blocked(offer);
    if (late) throw problem(410, `${late} Tej oferty nie można już kupić – nic nie zostało pobrane.`);
    const monthly = offer.billing === 'month';
    if (monthly && offers.subsOf(who.mc).some((s) => s.offer === offer.id && offers.live(s))) throw problem(409, 'Masz już tę subskrypcję – znajdziesz ją niżej, w „Twoja subskrypcja”. Nic nie zostało pobrane.');
    const running = until(who.mc);
    const gives = offers.givesOf(offer);
    if (running === 0 && (gives.plus || gives.pass) && !gives.hammers && !gives.things.length) throw problem(409, `Konto ${who.name} ma już Hammer+ na zawsze – ta oferta nic by mu nie dała. Nic nie zostało pobrane.`);
    // (a subscription gives one with every paid month, whatever the account holds)
    if (gives.pass && !monthly && battlepass.nextFor(who.mc).full) throw problem(409, `Masz już battle passy na ${battlepass.AHEAD} sezony – kup tę ofertę, gdy ruszy następny sezon. Nic nie zostało pobrane.`);
    const userId = `mc:${who.mc}`;
    const { requestId, open } = again(userId, body);
    if (open) return open;
    const promo = await promoOf(body.promo, offer, who, 'offer');
    const amount = offer.price - (promo?.discount ?? 0);
    const nick = String(who.name ?? '').slice(0, 16);
    const name = `${offer.name} – ${nick}`;
    const items = [{ id: `offer:${offer.id}`, name, price: amount, quantity: 1, productId: null, variant: null, eta: 'Od razu po płatności' }];
    const order = store.createOrder({ userId, kind: 'offer', items, amount, currency: currency(), requestId, promo, offer: { id: offer.id, name: offer.name, monthly, gives, mc: who.mc, nick }, consentAt: Date.now() });
    const promoLine = promo ? `Kod ${promo.code}: ${promo.label} (cena bez kodu ${codes.money(offer.price, currency())})${monthly ? ' – ta cena zostaje co miesiąc' : ''} · ` : '';
    return openPage(order, {
      name,
      monthly,
      metadata: { mc: who.mc, offer: offer.id },
      until: offers.endOf(offer), // a limited thing inside: the payment page does not outlive its edition by more than Stripe's half an hour
      description: `${promoLine}${offers.givesText(gives)}${monthly ? ' – co miesiąc, dopóki nie anulujesz (w launcherze: Sklep → Hammer+ i młotki)' : ''}. Dla konta Minecraft ${nick}.`,
      message: monthly
        ? 'Subskrypcja odnawia się co miesiąc. Anulujesz ją w każdej chwili w Hammer Launcherze – działa wtedy do końca opłaconego miesiąca.'
        : 'Wszystko z oferty trafi na Twoje konto w Hammer Launcherze od razu po płatności.',
    });
  }

  /**
   * A plan or an offer (one payment or a monthly subscription) – new in launcher 2.0.1, so the box „Chcę dostać zakup
   * od razu…” is always needed (src/web/consent.js): without `consent: true` nothing is opened at Stripe.
   */
  function checkout(who, body = {}) {
    if (body.consent !== true) return Promise.reject(problem(400, consent.REFUSED));
    return body.offer ? checkoutOffer(who, body) : checkoutPlan(who, body);
  }

  // ───────────── After a payment ─────────────
  /** A line for the team about what a payment handed out (and what it could not). */
  function handedText(out) {
    if (!out) return '';
    const bits = [];
    if (out.hammers) bits.push(`${out.hammers.toLocaleString('pl-PL')} 🔨`);
    if (out.plus?.covered) bits.push(out.plus.until === 0 ? 'Hammer+ (konto ma go już na zawsze)' : 'Hammer+ (już działa dłużej)');
    else if (out.plus?.record) bits.push(`Hammer+ ${out.plus.record.exp === 0 ? 'na zawsze' : `do ${plDate(out.plus.record.exp * 1000)}`}`);
    if (out.pass) bits.push(out.pass.name);
    for (const t of out.things ?? []) bits.push(t.had ? `${t.name} (już miał)` : t.name);
    const problems = out.problems?.length ? ` · ⚠️ nie wydano: ${out.problems.join('; ')} – wydaj ręcznie` : '';
    return `${bits.length ? ` · dostał: ${bits.join(', ')}` : ''}${problems}`;
  }

  /** Credits a subscription's paid invoice (once) and tells the team. */
  function creditOne(sub, inv) {
    if (mustWait(sub.gives)) {
      sub.waiting = true; // recheck reads it back from Stripe in the next round
      store.saveOffers();
      return null;
    }
    const out = offers.creditInvoice(sub, inv, { give, until });
    if (!out) return null;
    deps.paidXp?.({ mc: sub.mc, nick: sub.nick }, Number(inv.amount_paid) || 0); // every paid month is a purchase („Sezon”)
    const price = `${codes.money(Number(inv.amount_paid) || sub.amount, sub.currency)} / miesiąc`;
    log(out.first
      ? `🔁 Nowa subskrypcja **${sub.name}** – ${price} (konto \`${sub.nick}\`)${sub.promo ? ` · kod ${sub.promo}` : ''}${handedText(out)}`
      : `🔁 Subskrypcja **${sub.name}** odnowiona – ${sub.payments}. miesiąc, ${price} (konto \`${sub.nick}\`)${handedText(out)}`);
    return out;
  }

  /** Reads one subscription back from Stripe: its state, and every paid invoice not credited yet (oldest first). */
  async function syncSub(sub, now = Date.now()) {
    const [stripeSub, invoices] = await Promise.all([stripe.getSubscription(sub.id), stripe.paidInvoices(sub.id)]);
    const wasCancel = Boolean(sub.cancelAt);
    const wasLive = offers.live(sub);
    offers.applyStripeSub(sub, stripeSub, now);
    delete sub.waiting; // (creditOne puts it back when it still has to wait)
    let credited = 0;
    for (const inv of [...invoices].sort((a, b) => (a.created ?? 0) - (b.created ?? 0))) if (creditOne(sub, inv)) credited += 1;
    if (wasLive && !offers.live(sub)) log(`🔕 Subskrypcja **${sub.name}** zakończona (konto \`${sub.nick}\`) – opłaconych miesięcy: ${sub.payments ?? 0}`);
    else if (wasCancel !== Boolean(sub.cancelAt) && sub.payments && !(sub.quietUntil > now)) log(sub.cancelAt ? `🔕 Subskrypcja **${sub.name}** anulowana w Stripe (konto \`${sub.nick}\`) – działa do ${plDate(sub.periodEnd)}` : `🔁 Subskrypcja **${sub.name}** wznowiona w Stripe (konto \`${sub.nick}\`)`);
    return credited;
  }

  /** The first payment of an offer's order is in (server.js settle, once). */
  async function afterPaid(order, session) {
    if (order?.kind !== 'offer') return;
    if (!order.offer?.monthly) {
      if (mustWait(order.offer?.gives)) {
        store.updateOrder(order.id, { offer: { ...order.offer, waiting: true } });
        console.warn(`[web] oferta ${order.id}: bot nie zna jeszcze swojego serwera Discord – wydam ją, gdy się połączy.`);
        return;
      }
      if (order.offer?.waiting) store.updateOrder(order.id, { offer: { ...order.offer, waiting: undefined } });
      const out = offers.creditOrder(order, { give });
      if (out) log(`🎁 Oferta **${order.offer.name}** kupiona w launcherze za ${codes.money(order.amount, order.currency)} (konto \`${order.offer.nick}\`)${order.promo?.code ? ` · kod ${order.promo.code}` : ''}${handedText(out)}`);
      return;
    }
    const subId = typeof session?.subscription === 'string' ? session.subscription : session?.subscription?.id;
    if (!subId) {
      log(`⚠️ Subskrypcja **${order.offer.name}** (zamówienie \`${order.id}\`, konto \`${order.offer.nick}\`) – Stripe nie podał numeru subskrypcji. Sprawdź ją w panelu Stripe.`);
      return;
    }
    store.updateOrder(order.id, { subscription: subId });
    const sub = offers.startSub(subId, order);
    try {
      await syncSub(sub);
    } catch (err) {
      sub.checkedAt = 0; // the next round of recheck asks again
      console.warn(`[web] subskrypcja ${subId}:`, err.message);
    }
  }

  // ───────────── Stripe's notices ─────────────
  async function onEvent(event) {
    const type = event?.type ?? '';
    const obj = event?.data?.object ?? {};
    if (type === 'invoice.paid' || type === 'invoice.payment_succeeded') {
      const subId = offers.invoiceSub(obj);
      if (!subId) return true;
      const sub = offers.subOf(subId);
      if (sub) {
        if (obj.status === 'paid') creditOne(sub, obj);
        return true;
      }
      // Before the checkout's own notice: the first order is settled from its payment page (which starts the subscription).
      const order = store.getOrder(offers.invoiceMeta(obj).order_id ?? '');
      if (order?.kind === 'offer' && order.status === 'pending' && order.stripe_id) {
        const session = await stripe.getCheckout(order.stripe_id);
        await deps.settle(order, session, { fresh: true });
      }
      return true;
    }
    if (type === 'invoice.payment_failed') {
      const sub = offers.subOf(offers.invoiceSub(obj));
      if (sub && sub.payments) log(`⚠️ Płatność za subskrypcję **${sub.name}** nie przeszła (konto \`${sub.nick}\`) – Stripe spróbuje ponownie.${sub.gives?.plus?.monthly && sub.lastTarget ? ` Hammer+ z subskrypcji działa jeszcze do ${plDate(sub.lastTarget)}.` : ''}`);
      return true;
    }
    if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
      const sub = offers.subOf(obj.id);
      if (!sub) return true;
      const wasLive = offers.live(sub);
      const wasCancel = Boolean(sub.cancelAt);
      offers.applyStripeSub(sub, obj);
      if (wasLive && !offers.live(sub)) log(`🔕 Subskrypcja **${sub.name}** zakończona (konto \`${sub.nick}\`) – opłaconych miesięcy: ${sub.payments ?? 0}`);
      else if (wasCancel !== Boolean(sub.cancelAt) && !(sub.quietUntil > Date.now())) log(sub.cancelAt ? `🔕 Subskrypcja **${sub.name}** anulowana (konto \`${sub.nick}\`) – działa do ${plDate(sub.periodEnd)}` : `🔁 Subskrypcja **${sub.name}** wznowiona (konto \`${sub.nick}\`)`);
      return true;
    }
    return false;
  }

  /** Without any webhook: the running subscriptions that are due are read back from Stripe. → invoices credited */
  async function recheck(now = Date.now()) {
    // paid offers that waited for the bot to know its server (mustWait)
    for (const order of store.allOrders().filter((o) => o.kind === 'offer' && o.status === 'paid' && o.offer?.waiting)) await afterPaid(order);
    if (!deps.paymentsReady()) return 0;
    const due = offers
      .allSubs()
      .filter((s) => (s.waiting && !mustWait(s.gives)) || (offers.live(s) && now - (s.checkedAt ?? 0) >= (s.periodEnd && now >= s.periodEnd - 5 * 60_000 ? DUE_EVERY_MS : IDLE_EVERY_MS)))
      .slice(0, PER_ROUND);
    let credited = 0;
    for (const sub of due) {
      try {
        credited += await syncSub(sub, now);
      } catch (err) {
        sub.checkedAt = now; // asked again at the next due time
        console.warn(`[web] subskrypcja ${sub.id}:`, err.message);
      }
    }
    return credited;
  }

  /** The launcher after a payment page was opened: this account's subscriptions are looked at now. */
  async function checkAccount(mc, now = Date.now()) {
    if (!deps.paymentsReady()) return 0;
    let credited = 0;
    for (const sub of offers.subsOf(mc).filter((s) => offers.live(s) && now - (s.checkedAt ?? 0) >= 30_000).slice(0, 3)) {
      credited += await syncSub(sub, now).catch(() => 0);
    }
    return credited;
  }

  // ───────────── Cancel / resume ─────────────
  async function setCancel(sub, cancel, { by }) {
    if (!offers.live(sub)) throw problem(409, 'Ta subskrypcja już się skończyła.');
    if (!cancel && !sub.cancelAt) throw problem(409, 'Ta subskrypcja nie jest anulowana – odnawia się normalnie.');
    if (!cancel && sub.periodEnd && sub.periodEnd <= Date.now()) throw problem(409, 'Opłacony miesiąc już minął – kup subskrypcję od nowa.');
    if (cancel && sub.cancelAt) return sub;
    let stripeSub;
    try {
      stripeSub = await stripe.setCancelAtPeriodEnd(sub.id, cancel);
    } catch (err) {
      console.warn(`[web] subskrypcja ${sub.id}:`, err.message);
      throw problem(409, 'Stripe teraz nie odpowiada – spróbuj ponownie za chwilę.');
    }
    sub.quietUntil = Date.now() + 10 * 60_000; // Stripe's own notice of this change says nothing more to the team
    offers.applyStripeSub(sub, stripeSub);
    log(cancel
      ? `🔕 Subskrypcja **${sub.name}** anulowana ${by} (konto \`${sub.nick}\`) – działa do ${plDate(sub.periodEnd)}, nic więcej nie zostanie pobrane`
      : `🔁 Subskrypcja **${sub.name}** wznowiona ${by} (konto \`${sub.nick}\`) – odnowi się ${plDate(sub.periodEnd)}`);
    return sub;
  }

  /** The player's own: { id, action: 'cancel' | 'resume' } → the subscription as the launcher shows it. */
  async function subscription(who, body = {}) {
    const sub = offers.subOf(String(body.id ?? ''));
    if (!sub || sub.mc !== who.mc) throw problem(404, 'Nie ma takiej subskrypcji na tym koncie.');
    if (body.action !== 'cancel' && body.action !== 'resume') throw problem(400, 'Co zrobić z subskrypcją: anulować albo wznowić.');
    await setCancel(sub, body.action === 'cancel', { by: 'w launcherze' });
    return offers.publicSub(sub);
  }

  /** The owner's, from the panel: at the end of the month, or `now` – at once (Stripe stops it right away). */
  async function adminCancel(id, { now = false } = {}) {
    const sub = offers.subOf(id);
    if (!sub) throw problem(404, 'Nie ma takiej subskrypcji – odśwież panel.');
    if (!now) return setCancel(sub, true, { by: 'z panelu' });
    if (!offers.live(sub)) throw problem(409, 'Ta subskrypcja już się skończyła.');
    let stripeSub;
    try {
      stripeSub = await stripe.cancelSubscription(sub.id);
    } catch (err) {
      console.warn(`[web] subskrypcja ${sub.id}:`, err.message);
      throw problem(409, 'Stripe teraz nie odpowiada – spróbuj ponownie za chwilę.');
    }
    sub.quietUntil = Date.now() + 10 * 60_000;
    offers.applyStripeSub(sub, { ...stripeSub, status: 'canceled' });
    log(`🔕 Subskrypcja **${sub.name}** zakończona od razu z panelu (konto \`${sub.nick}\`) – opłaconych miesięcy: ${sub.payments ?? 0}`);
    return sub;
  }
  const adminResume = (id) => {
    const sub = offers.subOf(id);
    if (!sub) throw problem(404, 'Nie ma takiej subskrypcji – odśwież panel.');
    return setCancel(sub, false, { by: 'z panelu' });
  };

  // ───────────── What the launcher's shop gets beside the wallet ─────────────
  function plansJson() {
    if (!deps.plansOnSale()) return [];
    return store.plusPlans().map((p) => ({ id: p.id, name: p.name, days: p.days, price: p.price, text: codes.money(p.price, currency()) }));
  }
  function extra(who) {
    const running = until(who.mc);
    return {
      plans: plansJson(),
      offers: deps.paymentsReady() ? offers.publicList(currency(), who.mc) : [],
      subscriptions: offers.launcherSubs(who.mc),
      plusUntil: running === 0 ? 0 : running ? running * 1000 : null,
    };
  }

  /**
   * The code field of the launcher's pay window („Masz kod?” in 2.0.1): what the code takes off the packs, the plans and the offers for this account →
   * { code, label, creator, packs [], plans [], offers [] } (each row { id, price, discount, total, text, percent?,
   * note? }). Not a promo / creator code at all → 404 with redeem: true – the launcher then tries it as an item / gift
   * code („Mam kod”). A code that works on none of them → 409 with the reason.
   */
  function promo(who, codeRaw) {
    const code = codes.normalize(codeRaw);
    if (!code) throw problem(400, 'Wpisz kod – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    if (!codes.findPromo(code)) throw Object.assign(problem(404, 'To nie jest kod rabatowy.'), { redeem: true });
    const cur = currency();
    let refusal = null;
    const seen = [];
    const rows = (list, what) =>
      list
        .map((product) => {
          const q = codes.quote(code, product, `mc:${who.mc}`, { currency: cur, mc: who.mc, what });
          if (q.error) {
            refusal ??= q.error;
            return null;
          }
          seen.push(q);
          return { id: product.id, price: product.price, discount: q.discount, total: q.total, text: codes.money(q.total, cur), ...(q.percent != null && { percent: q.percent }), ...(q.note && { note: q.note }) };
        })
        .filter(Boolean);
    const ready = deps.paymentsReady();
    const packs = ready ? rows(shop.packs(), 'hammers') : [];
    const plans = deps.plansOnSale() ? rows(store.plusPlans(), 'plus') : [];
    const offerRows = ready ? rows(offers.onSale(), 'offer') : [];
    if (!seen.length) throw problem(409, refusal ?? 'Ten kod nie działa na nic, co jest teraz w Sklepie.');
    const label = codes.spanLabel(seen);
    return { code: seen[0].code, label: label.length <= PROMO_LABEL ? label : '', creator: seen[0].creator ?? null, packs, plans, offers: offerRows };
  }

  return { checkout, checkoutPlan, checkoutOffer, afterPaid, onEvent, recheck, checkAccount, subscription, adminCancel, adminResume, extra, promo, syncSub };
}

module.exports = { create, DUE_EVERY_MS, IDLE_EVERY_MS };
