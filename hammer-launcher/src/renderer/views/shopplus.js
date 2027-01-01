'use strict';
/* „Hammer+ i młotki” – the money side of the Sklep (main: hammers.js; the website: hammershop-bot/src/web/offerpay.js). Here:
   – the offers' banner in the dock of „Witryna” (views/shop.js): the owner's featured offers turn every 10 s (one dot per offer, the
     one shown a gold pill – a click switches; a pause under the mouse, still for prefers-reduced-motion); without one a Hammer+ and młotki banner stands there,
   – the page „Hammer+ i młotki” (id `money`, a tab of the Sklep): Hammer+ for this very account, the owner's offers (once or every month), the packs of
     młotki, the account's subscriptions with „Anuluj subskrypcję” / „Wznów”, „Mam kod” (a Hammer+ code or a code for
     młotki only – the owner, 19 December), „Zaproś znajomego” (views/plus.js) and the wallet's history,
   – the window before Stripe: what is bought, the field for a creator / promo code (the supported creator's code goes
     in by itself) and the consent box (the owner, 18 December: no „Masz kod?” card any more – the code goes in there),
   – the window that waits for Stripe while the player pays in the browser.
   HS.shopPlus is what views/shop.js uses. */

(() => {
  const { api, h, clear, icon, fmt, state, attempt } = HS;
  const ROTATE_MS = 10_000;
  const ui = () => HS.shopUi; // coin, coins, current, load, entryOf, nameText – views/shop.js

  /* ── the banner's turning ── */
  let slide = 0; // which featured offer the banner shows (kept while the page draws itself again)
  let timer = null;
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  function stop() {
    clearInterval(timer);
    timer = null;
  }

  const current = () => ui().current();
  /** What a code does to one product – the row of the website's answer ({ id, price, total, text, percent? }), or null. */
  const rowOf = (promo, kind, item) => (promo?.[`${kind}s`] ?? []).find((x) => x.id === item.id && x.price === item.price) ?? null;

  /* ── what an offer is and gives ── */
  const monthly = (o) => o.billing === 'month';
  /** Hammer+ of an offer in words: „Hammer+ co miesiąc”, „Hammer+ na zawsze”, „Hammer+ na 30 dni”. */
  function plusWords(plus) {
    if (!plus) return null;
    if (plus.monthly) return 'Hammer+ co miesiąc';
    if (plus.forever) return 'Hammer+ na zawsze';
    return `Hammer+ na ${fmt.count(plus.days, 'dzień', 'dni', 'dni')}`;
  }
  /** Which season the battle pass of an offer is for on this account (the website says it: the one that runs, or the next one without a pass). */
  const passSeason = (o) => (o.passFor ? `Battle pass na Sezon ${o.passFor.n} – ${o.passFor.name}` : 'Złota ścieżka jednego sezonu');
  /** Before paying for an offer with a battle pass: which season it is for – and that a running Hammer+ opens the golden path anyway. */
  function passNote(o, st) {
    const text =
      st.plusUntil === 0
        ? 'Masz Hammer+ na zawsze, więc złota ścieżka jest u Ciebie zawsze otwarta – battle pass z tej oferty nic Ci nie doda.'
        : st.plus
          ? 'Masz Hammer+, więc złota ścieżka jest już otwarta. Battle pass przyda się, gdy Hammer+ skończy się przed końcem sezonu.'
          : o.passFor && !o.passFor.first
            ? `Battle pass na teraz już masz – ten będzie na Sezon ${o.passFor.n} – ${o.passFor.name}.`
            : null;
    return text ? h('p.muted.sm-buy-note', text) : null;
  }
  /** The parts of an offer as small chips: Hammer+, młotki, the things (by the launcher's own names when it knows them). */
  function givesChips(o) {
    const thing = (t) => {
      const e = ui().entryOf(t.key);
      return e ? h('span.offer-give', icon('gem'), h('span', ui().nameText(e))) : h('span.offer-give', icon('gem'), HS.raw(h('span', t.name)));
    };
    return [
      o.plus ? h('span.offer-give.plus', icon('crown'), h('span', plusWords(o.plus))) : null,
      o.hammers ? h('span.offer-give.coins', ui().coins(o.hammers), monthly(o) ? h('span', 'co miesiąc') : null) : null,
      o.pass ? h('span.offer-give.plus', { title: passSeason(o) }, icon('crown'), h('span', 'Battle pass'), monthly(o) ? h('span', 'co miesiąc') : null) : null,
      ...o.things.map(thing),
    ];
  }
  /** The colours and the banner of an offer as CSS variables. */
  const looks = (o) => ({ '--offer-a': o.colors[0], '--offer-b': o.colors[1], ...(o.bannerImage && { '--offer-pic': `url("${o.bannerImage}")` }) });
  /**
   * The offer's icon: its picture, its emoji, or a gift. On its own tile – or bare, when the owner chose „Tło ikonki:
   * Przezroczyste” in /admin (iconBg false – the owner, 19 December: a picture with a see-through background).
   */
  function offerIcon(o, cls = '') {
    const bare = o.iconBg === false ? '.bare' : '';
    if (o.iconImage) return h(`span.offer-icon${bare}${cls}`, h('img', { src: o.iconImage, alt: '', draggable: 'false' }));
    if (o.icon) return HS.raw(h(`span.offer-icon.emoji${bare}${cls}`, o.icon));
    return h(`span.offer-icon${cls}`, icon(o.plus ? 'crown' : 'gift'));
  }
  /** The offers that can be bought now – one with a limited thing goes the moment that edition ends (js/limited.js). */
  const offersOf = (st) => st.offers.filter((o) => HS.limited.open({ until: o.endsAt }));
  /** „⏳ Jeszcze 2 dni 5 h” on such an offer. */
  const offerLeft = (o) => (o.endsAt ? HS.limited.countdown(o.endsAt, '.on-offer') : null);
  /** The price of an offer (a code lowers it in the window before Stripe). */
  function offerPrice(o, cls = '', { long = false } = {}) {
    return h(
      `div.offer-price${cls}`,
      HS.raw(h('span.offer-amount', h('b', o.text))),
      h('small', monthly(o) ? (long ? 'co miesiąc · anulujesz, kiedy chcesz' : 'co miesiąc') : 'jednorazowo'),
    );
  }

  /* ── paying in the browser ── */
  /** What the account has now – the window that waits for Stripe compares it with what comes. */
  function snapshot(st, item = null) {
    return {
      passFor: passOf(st, item),
      hammers: st?.hammers ?? 0,
      plusUntil: st?.plusUntil ?? null,
      owned: st?.catalogue.filter((e) => e.owned).length ?? 0,
      subs: (st?.subscriptions ?? []).filter((s) => s.state !== 'ended').map((s) => s.id),
    };
  }
  const passOf = (st, item) => st?.offers.find((o) => o.id === item?.id)?.passFor?.n ?? null;
  /** Did the payment arrive? A pack: more młotki; Hammer+: it moved; an offer: anything of it. */
  function arrived(kind, item, before, st) {
    if (!st) return false;
    const plusMoved = st.plusUntil !== null && st.plusUntil !== before.plusUntil;
    if (kind === 'pack') return st.hammers > before.hammers;
    if (kind === 'plan') return plusMoved;
    if (monthly(item)) return st.subscriptions.some((s) => s.offer === item.id && s.state !== 'ended' && !before.subs.includes(s.id));
    // (a battle pass came: the next one of this offer would be for another season)
    if (item.pass && before.passFor && passOf(st, item) && passOf(st, item) !== before.passFor) return true;
    return st.hammers > before.hammers || plusMoved || st.catalogue.filter((e) => e.owned).length > before.owned;
  }

  /**
   * The window that waits for Stripe: the payment page is open in the browser, the launcher asks the website every
   * few seconds (and at „Sprawdź teraz”) until what was bought is on the account – then onPaid().
   */
  function payDialog({ kind, item, before }, onPaid) {
    let closed = false;
    let timer2 = null;
    const st = current();
    const who = st?.account.name ?? '';
    const what = {
      pack: () => h('b', h('span', 'Paczka:'), ' ', fmt.count(item.hammers, 'młotek', 'młotki', 'młotków')),
      plan: () => h('b', h('span', 'Hammer+:'), ' ', HS.raw(h('span', item.name))),
      offer: () => h('b', h('span', monthly(item) ? 'Subskrypcja:' : 'Oferta:'), ' ', HS.raw(h('span', item.name))),
    }[kind]();
    const lines = {
      pack: 'Otworzyliśmy stronę płatności Stripe w Twojej przeglądarce. Gdy zapłacisz, młotki pojawią się tutaj same – nie zamykaj launchera.',
      plan: 'Otworzyliśmy stronę płatności Stripe w Twojej przeglądarce. Gdy zapłacisz, Hammer+ włączy się sam na tym koncie – nie zamykaj launchera.',
      offer: monthly(item)
        ? 'Otworzyliśmy stronę płatności Stripe w Twojej przeglądarce. Gdy zapłacisz, subskrypcja ruszy, a wszystko z niej trafi na Twoje konto samo – nie zamykaj launchera.'
        : 'Otworzyliśmy stronę płatności Stripe w Twojej przeglądarce. Gdy zapłacisz, wszystko z oferty trafi na Twoje konto samo – nie zamykaj launchera.',
    };
    const note = h('p.shop-pay-note', 'Czekamy na potwierdzenie płatności…');
    const check = h('button.btn', { type: 'button' }, icon('refresh'), 'Sprawdź teraz');
    const m = HS.modal({
      title: 'Dokończ płatność w przeglądarce',
      icon: 'card',
      body: h(
        `div.shop-pay.k-${kind}`,
        h('div.shop-pay-coin', kind === 'pack' ? ui().coin('.xl') : kind === 'plan' ? h('span.shop-pay-crown', icon('crown')) : offerIcon(item, '.md'), h('span.spinner')),
        h('div', what, h('p.muted', lines[kind]), who ? h('p.shop-pay-who', h('span', 'Konto:'), ' ', HS.raw(h('b', who))) : null, note),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'), check],
      onClose: () => {
        closed = true;
        clearTimeout(timer2);
      },
    });
    const thanks = {
      pack: 'Młotki są już na Twoim koncie. Dziękujemy!',
      plan: 'Hammer+ działa na Twoim koncie. Dziękujemy!',
      offer: monthly(item) ? 'Subskrypcja działa – wszystko z niej jest już na Twoim koncie. Dziękujemy!' : 'Wszystko z oferty jest już na Twoim koncie. Dziękujemy!',
    };
    const look = async (byHand) => {
      const now = await ui()
        .load({ check: true })
        .catch(() => null);
      if (closed) return;
      if (arrived(kind, item, before, now)) {
        m.close();
        HS.sound?.play?.('success');
        HS.toast('ok', thanks[kind], 7000);
        if (item.pass) HS.seasonUi.ask(); // the golden path is open now
        onPaid();
        return;
      }
      if (byHand) note.textContent = 'Płatność jeszcze do nas nie dotarła. Zaraz sprawdzimy ponownie.';
      timer2 = setTimeout(look, 5000);
    };
    check.onclick = () => (clearTimeout(timer2), HS.busy(check, () => look(true)));
    timer2 = setTimeout(look, 6000);
    return m;
  }

  /**
   * The window before Stripe: what is bought, for which account and for how much (a subscription: that it renews every
   * month and how to stop it), the field „Kod twórcy albo promocyjny” (the owner, 18 December: the code goes in here,
   * right above the consent box – a running „Wspieraj twórcę” fills its creator's code in by itself, else the player
   * may type one; it lowers the price shown at once) and the box „Chcę dostać zakup od razu…” – never ticked in
   * advance, right above „Przejdź do płatności”, which waits for it (the website checks it too –
   * hammershop-bot/src/web/consent.js). A code typed but not used yet is tried at „Przejdź do płatności” – one that
   * does not work stops there with the reason.
   * → { code, creator } when the player goes on to pay (creator: a creator code typed by hand – it may start
   *   „Wspieraj twórcę”), null when not.
   */
  function buyDialog(kind, item, st) {
    return new Promise((resolve) => {
      let done = false;
      let applied = null; // { code, creator, row, fromSupport }
      const finish = (value) => {
        if (done) return;
        done = true;
        m.close();
        resolve(value);
      };
      const what = {
        pack: () => ({ title: 'Kup młotki', mark: ui().coin('.xl'), name: h('b', fmt.count(item.hammers, 'młotek', 'młotki', 'młotków')) }),
        plan: () => ({ title: 'Kup Hammer+', mark: h('span.shop-pay-crown', icon('crown')), name: HS.raw(h('b', item.name)) }),
        offer: () => ({ title: monthly(item) ? 'Subskrypcja co miesiąc' : 'Kup ofertę', mark: offerIcon(item, '.md'), name: HS.raw(h('b', item.name)) }),
      }[kind]();
      const month = kind === 'offer' && monthly(item);

      // what it costs – drawn again when a code goes in or out (the code itself shows in its own box below)
      const priceBox = h('div.sm-buy-price');
      const noteBox = month ? h('div') : null;
      const paint = () => {
        const row = applied?.row ?? null;
        const price = row ? row.text : item.text;
        clear(priceBox, row ? HS.raw(h('s', item.text)) : null, HS.raw(h('b', price)), h('small', month ? 'co miesiąc' : 'jednorazowo'));
        if (noteBox)
          clear(
            noteBox,
            h('p.muted.sm-buy-note', `„${item.name}” kosztuje ${price} co miesiąc. Płatność odnawia się sama, dopóki jej nie anulujesz – zrobisz to jednym kliknięciem w Sklepie → „Hammer+ i młotki”. Do końca opłaconego miesiąca masz wszystko, co z niej dostajesz.`),
          );
      };

      // the code: one field, or the code that works with „Usuń”
      const input = h('input.input.code-input', { maxLength: 40, placeholder: 'np. STREAM10', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Kod twórcy albo promocyjny' });
      const said = h('p.shop-code-error', { hidden: true, role: 'alert' });
      const use = h('button.btn', { type: 'submit' }, icon('check'), 'Użyj kodu');
      const form = h('form.shop-code-form.sm-buy-form', input, use);
      const codeBox = h('div.sm-buy-codebox');
      const fail = (text) => Object.assign(said, { textContent: text, hidden: false });
      input.addEventListener('input', () => {
        // a code of the Sklep is written in capitals (a Hammer+ code HP1.… stays as pasted – it is answered below)
        if (!/^hp1\./i.test(input.value)) {
          const at = input.selectionStart;
          input.value = input.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
          input.setSelectionRange(at, at);
        }
        said.hidden = true;
      });
      const drawCode = () => {
        if (!applied) {
          clear(codeBox, h('div.sm-buy-codehead', icon('tag'), h('b', 'Kod twórcy albo promocyjny'), h('span.dim', 'jeśli masz')), form, said);
          return;
        }
        clear(
          codeBox,
          h(
            'div.shop-code.on.sm-buy-on',
            h('span.shop-code-ico', icon('check')),
            h(
              'div.grow',
              h('b', h('span', 'Kod działa:'), ' ', HS.raw(h('span.shop-code-name', applied.code)), applied.row.percent ? HS.raw(h('span.shop-code-off', `−${applied.row.percent}%`)) : null),
              applied.creator ? h('small', h('span', 'Wspierasz twórcę:'), ' ', HS.raw(h('b', applied.creator))) : null,
              applied.fromSupport ? h('small.shop-code-from', icon('heart'), h('span', 'Wpisany sam – z „Wspieraj twórcę”.')) : null,
            ),
            h('button.btn.sm.ghost', { type: 'button', onclick: () => ((applied = null), (input.value = ''), drawCode(), paint(), input.focus()) }, icon('close'), 'Usuń kod'),
          ),
        );
      };
      /** Asks the website what the code does to this very product – the reason is thrown when it does nothing. */
      async function apply(typed, fromSupport = false) {
        if (/^hp1\./i.test(typed)) throw new Error('To kod Hammer+ – zamknij to okno i wpisz go w „Mam kod” obok.');
        const promo = await api.hammers.promo(typed, true);
        const row = rowOf(promo, kind, item);
        if (!row) throw new Error(`Kod ${promo.code} nie działa na ten zakup.`);
        applied = { code: promo.code, creator: promo.creator ?? null, row, fromSupport };
        drawCode();
        paint();
      }
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const typed = input.value.trim();
        if (!typed) return input.focus();
        said.hidden = true;
        HS.busy(use, () =>
          apply(typed).then(
            () => HS.sound?.play?.('success'),
            (err) => (fail(err?.message ?? String(err)), input.focus()),
          ),
        );
      });

      const box = h('input', { type: 'checkbox', class: 'sm-consent-input' });
      const go = h('button.btn.gold.sm-consent-pay', { type: 'button', disabled: true }, icon('card'), 'Przejdź do płatności');
      go.onclick = async () => {
        if (!box.checked) return;
        const typed = input.value.trim();
        if (!applied && typed) {
          // typed but not used yet: it counts only when it works – a wrong one stops here, nothing is paid
          const ok = await HS.busy(go, () =>
            apply(typed).then(
              () => true,
              (err) => (fail(err?.message ?? String(err)), input.focus(), false),
            ),
          );
          if (!ok) return;
        }
        finish(applied ? { code: applied.code, creator: applied.fromSupport ? null : applied.creator ? { code: applied.code, creator: applied.creator } : null } : { code: '', creator: null });
      };
      box.addEventListener('change', () => (go.disabled = !box.checked));
      const website = String(state.info?.config?.website ?? 'https://hammerclient.com').replace(/\/+$/, '');
      drawCode();
      paint();
      const m = HS.modal({
        title: what.title,
        icon: 'card',
        body: h(
          `div.sm-buy.k-${kind}`,
          h('div.sm-buy-what', h('div.sm-buy-mark', what.mark), h('div.grow', what.name, st.account?.name ? h('small', h('span', 'Konto:'), ' ', HS.raw(h('b', st.account.name))) : null), priceBox),
          noteBox,
          item.pass ? passNote(item, st) : null,
          codeBox,
          h(
            'label.sm-consent',
            box,
            h('span.sm-consent-box', { 'aria-hidden': 'true' }, icon('check')),
            h(
              'span.sm-consent-text',
              h('span', 'Chcę dostać zakup od razu. Wiem, że to produkt cyfrowy: po jego dostarczeniu tracę prawo odstąpienia od umowy i nie ma zwrotów.'),
              ' ',
              h('button.link-btn.sm-consent-terms', { type: 'button', onclick: (e) => (e.preventDefault(), HS.open(`${website}/regulamin#r8`)) }, 'Regulamin', icon('external')),
            ),
          ),
        ),
        foot: [h('button.btn.ghost', { type: 'button', onclick: () => finish(null) }, 'Anuluj'), go],
        onClose: () => finish(null),
      });
      // „Wspieraj twórcę” runs: its creator's code goes in by itself (a code that does not lower this – quietly left out)
      const backing = HS.shopUi.supportOf?.(st);
      if (backing?.code) {
        input.value = backing.code;
        apply(backing.code, true).catch(() => {
          if (!applied && input.value === backing.code) input.value = '';
        });
      }
    });
  }

  /**
   * Buys a pack, a plan or an offer: the window above first, then Stripe's page opens in the browser (with the code
   * when one went in) and the waiting window shows. A creator code typed by hand while the account supports nobody
   * starts „Wspieraj twórcę” too (backCreator).
   */
  async function pay(kind, item, btn, draw) {
    const st = current();
    if (!st) return;
    const chosen = await buyDialog(kind, item, st);
    if (!chosen) return;
    const before = snapshot(st, item);
    await HS.busy(btn, async () => {
      const res = await attempt(() => api.hammers.checkout({ [kind]: item.id }, chosen.code, true));
      if (!res) return;
      if (chosen.creator) backCreator(st, chosen.creator);
      payDialog({ kind, item, before }, () => draw());
    });
  }

  /* ── the banner at the top of the Sklep ── */
  function slideOf(o, on, draw, tabGo) {
    const buy = o.subscribed
      ? h('button.btn.sb-cta.ghost', { type: 'button', onclick: () => tabGo() }, icon('calendar-check'), 'Masz ją – zarządzaj')
      : h('button.btn.gold.sb-cta', { type: 'button', 'data-offer': o.id }, icon(monthly(o) ? 'calendar-check' : 'card'), monthly(o) ? 'Subskrybuj' : 'Kup teraz');
    if (!o.subscribed) buy.onclick = () => pay('offer', o, buy, draw);
    return h(
      `article.sb-slide${on ? '.on' : ''}${o.bannerImage ? '.pic' : ''}`,
      { style: looks(o), 'data-offer': o.id, 'aria-hidden': on ? null : 'true' },
      h('span.sb-bg', { 'aria-hidden': 'true' }),
      ui().fx.aurora('.sb'),
      h('span.sb-shade', { 'aria-hidden': 'true' }),
      h('span.sb-rays', { 'aria-hidden': 'true' }),
      ui().fx.embers(18, o.id, 250),
      h(
        'div.sb-body',
        offerIcon(o, '.lg'),
        h(
          'div.sb-text',
          h('div.sb-eyebrow', o.badge ? HS.raw(h('span.sb-badge', o.badge)) : null, h('span', monthly(o) ? 'Subskrypcja' : 'Oferta'), offerLeft(o)),
          HS.raw(h('h2.sb-name', o.name)),
          o.line ? HS.raw(h('p.sb-line', o.line)) : null,
          h('div.sb-gives', givesChips(o)),
        ),
        h('div.sb-buy', offerPrice(o, '.big', { long: true }), buy),
      ),
    );
  }

  /** Without a featured offer: Hammer+ and the młotki stand at the top. */
  function fallback(st, tabGo) {
    const cheapest = st.plans.reduce((a, p) => (!a || p.price < a.price ? p : a), null);
    const on = st.plusUntil === 0 || (st.plusUntil ?? 0) > Date.now() || st.plus;
    return h(
      'section.shop-banner.fallback',
      h(
        'article.sb-slide.on.plus',
        h('span.sb-bg', { 'aria-hidden': 'true' }),
        ui().fx.aurora('.sb'),
        h('span.sb-shade', { 'aria-hidden': 'true' }),
        h('span.sb-rays', { 'aria-hidden': 'true' }),
        ui().fx.embers(18, 'hammer-plus', 250),
        h(
          'div.sb-body',
          h('span.offer-icon.lg.crown', icon('crown')),
          h(
            'div.sb-text',
            h('div.sb-eyebrow', h('span', 'Hammer+ i młotki')),
            h('h2.sb-name', on ? 'Masz Hammer+ – odbieraj młotki co dzień' : 'Hammer+ – cała szafa naraz'),
            h(
              'p.sb-line',
              on
                ? 'Nosisz całą szafę i zbierasz złotą ścieżkę sezonu. Młotki dokupisz w paczkach – płacisz kartą w przeglądarce.'
                : 'Cała szafa od razu, złota ścieżka sezonu i codziennie młotki w prezencie. Kupisz go tutaj, kartą w przeglądarce.',
            ),
            h('div.sb-gives', h('span.offer-give.plus', icon('crown'), h('span', 'Hammer+')), h('span.offer-give.coins', ui().coin(), h('span', 'Paczki młotków'))),
          ),
          h(
            'div.sb-buy',
            cheapest && !on ? h('div.offer-price.big', HS.raw(h('span.offer-amount', h('small.from', 'od'), ' ', h('b', cheapest.text))), h('small', 'Hammer+ na Twoje konto')) : null,
            h('button.btn.gold.sb-cta', { type: 'button', onclick: () => tabGo() }, icon('crown'), 'Zobacz Hammer+ i młotki'),
            h('button.link-btn.sb-more', { type: 'button', onclick: () => HS.go('plus') }, 'Co daje Hammer+?', icon('chevron-right')),
          ),
        ),
      ),
      ui().fx.ring('.sb-ring'),
    );
  }

  /**
   * The banner: the featured offers turning every 10 s (or a Hammer+ banner without one). draw(): the page draws
   * itself again (after a purchase); tabGo(): opens „Hammer+ i młotki”.
   */
  function banner({ draw, tabGo }) {
    stop();
    const st = current();
    if (!st) return null;
    const featured = offersOf(st).filter((o) => o.featured);
    if (!featured.length) return fallback(st, tabGo);
    slide %= featured.length;
    const slides = featured.map((o, i) => slideOf(o, i === slide, draw, tabGo));
    // One dot per offer (how many there are), the one shown is a wide gold pill; a click on a dot (or ← / → with the
    // keyboard on it) switches by hand – no arrows, no numbers (the owner, 16 December).
    const dots = featured.map((o, i) =>
      h(`button.sb-dot${i === slide ? '.on' : ''}`, {
        type: 'button',
        title: o.name,
        'aria-label': `Oferta ${i + 1} z ${featured.length}`,
        'aria-current': i === slide ? 'true' : null,
        onclick: () => show(i, true),
      }),
    );
    const many = featured.length > 1;
    let paused = false;
    const root = h(
      `section.shop-banner${many ? '.many' : ''}`,
      { 'aria-roledescription': 'karuzela', 'aria-label': 'Oferty' },
      h('div.sb-track', slides),
      ui().fx.ring('.sb-ring'),
      many ? h('div.sb-dots', dots) : null,
      many ? h('span.sb-time', { 'aria-hidden': 'true' }, h('i')) : null,
    );
    if (many)
      root.addEventListener('keydown', (e) => {
        if (e.target.closest?.('input, textarea')) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          show(slide + (e.key === 'ArrowLeft' ? -1 : 1), true);
          root.querySelector('.sb-dot.on')?.focus?.();
        }
      });
    function show(i, byHand = false) {
      slide = ((i % featured.length) + featured.length) % featured.length;
      slides.forEach((el, n) => {
        el.classList.toggle('on', n === slide);
        el.setAttribute('aria-hidden', n === slide ? 'false' : 'true');
        for (const b of el.querySelectorAll('button')) b.tabIndex = n === slide ? 0 : -1;
      });
      dots.forEach((d, n) => (d.classList.toggle('on', n === slide), d.setAttribute('aria-current', n === slide ? 'true' : 'false')));
      // the thin line under the banner starts filling again (it shows the 10 s until the next offer)
      for (const line of root.querySelectorAll('.sb-time i')) (line.style.animation = 'none'), line.offsetWidth, (line.style.animation = '');
      if (byHand) restart();
    }
    function restart() {
      stop();
      if (featured.length < 2 || still()) return;
      timer = setInterval(() => {
        if (!root.isConnected) return stop();
        if (!paused && !document.hidden) show(slide + 1);
      }, ROTATE_MS);
    }
    const pause = (on) => {
      paused = on;
      root.classList.toggle('paused', on);
    };
    // It waits under the mouse and while the keyboard is on it; a dot or an arrow clicked with the mouse keeps the focus
    // but not the pause – the next offer comes 10 s after the click once the mouse has left.
    const keyed = (el = document.activeElement) => root.contains(el) && el.matches?.(':focus-visible') === true;
    root.addEventListener('mouseenter', () => pause(true));
    root.addEventListener('mouseleave', () => pause(keyed()));
    root.addEventListener('focusin', (e) => pause(root.matches(':hover') || keyed(e.target)));
    root.addEventListener('focusout', (e) => !root.contains(e.relatedTarget) && pause(root.matches(':hover')));
    root.classList.toggle('still', still());
    slides.forEach((el, n) => el.querySelectorAll('button').forEach((b) => (b.tabIndex = n === slide ? 0 : -1)));
    restart();
    return root;
  }

  /* ── „Hammer+ i młotki” ── */
  /*
   * A creator code works on everything: typed in the window before paying it lowers what is bought – and, while the
   * account supports nobody, it also starts „Wspieraj twórcę” in the Sklep (prices stay, the creator gets a part in
   * młotki). A creator someone already supports is never swapped behind their back. Quietly – a code the website takes
   * for no support (no Minecraft account for the młotki, one's own) only lowers the price.
   */
  function backCreator(st, given) {
    if (!given?.creator || !st?.supportPercent || HS.shopUi.supportOf?.(st)) return;
    api.hammers
      .support(given.code)
      .then((res) => {
        if (!res?.support?.creator) return;
        const days = current()?.supportDays || st.supportDays || 14;
        HS.toast('ok', `Wspierasz też ${res.support.creator} w Sklepie przez ${fmt.count(days, 'dzień', 'dni', 'dni')} – ceny kosmetyków się nie zmieniają, a twórca dostaje ${st.supportPercent}% w młotkach.`, 6000);
      })
      .catch(() => {});
  }

  /** The account's subscriptions: what renews when, „Anuluj subskrypcję” and „Wznów”. */
  function subsCard(st) {
    const subs = st.subscriptions;
    if (!subs.length) return null;
    const row = (s) => {
      const offer = st.offers.find((o) => o.id === s.offer) ?? null;
      const day = s.periodEnd ? fmt.day(s.periodEnd) : '';
      const line = {
        active: day ? `Odnowi się ${day} – ${s.text} co miesiąc` : `${s.text} co miesiąc`,
        ending: day ? `Anulowana – działa do ${day}. Nic więcej nie zostanie pobrane.` : 'Anulowana – działa do końca opłaconego miesiąca.',
        past_due: 'Płatność nie przeszła – Stripe spróbuje ponownie. Sprawdź kartę w e-mailu od Stripe.',
        ended: 'Zakończona.',
      }[s.state];
      const chip = {
        active: HS.chip('Aktywna', 'ok', 'check'),
        ending: HS.chip('Anulowana', 'warn', 'clock'),
        past_due: HS.chip('Płatność czeka', 'err', 'warning'),
        ended: HS.chip('Zakończona', null, 'check'),
      }[s.state];
      const act = (action) => async (e) => {
        const btn = e.currentTarget;
        if (action === 'cancel') {
          const yes = await HS.confirmDialog({
            title: 'Anulować subskrypcję?',
            text: day
              ? `„${s.name}” skończy się ${day} – do tego dnia masz wszystko, co z niej dostajesz. Nic więcej nie zostanie pobrane. Zmienisz zdanie? Kliknij „Wznów”.`
              : `„${s.name}” skończy się z końcem opłaconego miesiąca. Nic więcej nie zostanie pobrane.`,
            confirm: 'Anuluj subskrypcję',
            danger: true,
          });
          if (!yes) return;
        }
        await HS.busy(btn, async () => {
          const res = await attempt(() => api.hammers.subscription(s.id, action));
          if (res) HS.toast('ok', action === 'cancel' ? 'Subskrypcja anulowana – działa do końca opłaconego miesiąca.' : 'Subskrypcja wznowiona – odnowi się jak dotąd.', 6000);
        });
      };
      return h(
        `div.sm-sub.${s.state}`,
        { 'data-sub': s.id },
        offer ? offerIcon(offer) : h('span.offer-icon', icon('calendar-check')),
        h(
          'div.grow',
          h('div.sm-sub-top', HS.raw(h('b.ellipsis', s.name)), chip),
          s.gives ? HS.raw(h('small.sm-sub-gives', s.gives)) : null,
          h('small', line),
          s.payments ? h('small.dim', h('span', 'Opłacone miesiące:'), ' ', h('b', String(s.payments))) : null,
        ),
        s.state === 'active' || s.state === 'past_due' ? h('button.btn.sm.ghost.sm-sub-cancel', { type: 'button', onclick: act('cancel') }, 'Anuluj subskrypcję') : null,
        s.state === 'ending' ? h('button.btn.sm.primary.sm-sub-resume', { type: 'button', onclick: act('resume') }, icon('refresh'), 'Wznów') : null,
      );
    };
    return h('section.card.sm-subs-card', h('div.card-head', icon('calendar-check'), h('h2.grow', subs.length > 1 ? 'Twoje subskrypcje' : 'Twoja subskrypcja')), h('div.sm-subs', subs.map(row)));
  }

  /** Hammer+ for this account: the plans of the website's price list. */
  function plusCard(st, draw) {
    const forever = st.plusUntil === 0;
    const running = st.plusUntil && st.plusUntil > Date.now();
    const status = forever ? HS.chip('Masz na zawsze', 'gold', 'crown') : running ? HS.chip(`Działa do ${fmt.day(st.plusUntil)}`, 'gold', 'crown') : null;
    const most = st.plans.reduce((a, p) => (p.days && (!a || p.days > a.days) ? p : a), null);
    const plans = st.plans.map((p) => {
      const buy = h('button.btn.gold', { type: 'button', disabled: forever }, icon('card'), 'Kup');
      buy.onclick = () => pay('plan', p, buy, draw);
      // (the title is the website's own name of the plan – never translated)
      return HS.raw(
        h(
          `div.sm-plan${p.days ? '' : '.forever'}`,
          { 'data-plan': p.id, title: p.name },
          p.days ? null : ui().fx.ring(),
          p.days ? null : ui().fx.embers(9, p.id, 200),
          !p.days ? h('span.shop-pack-flag', 'Na zawsze') : p === most && st.plans.length > 2 ? h('span.shop-pack-flag.mid', 'Najwięcej dni') : null,
          h('span.sm-plan-crown', icon('crown')),
          h('b.sm-plan-amount', p.days ? fmt.num(p.days) : 'Na zawsze'),
          h('span.sm-plan-days', p.days ? `${fmt.plural(p.days, 'dzień', 'dni', 'dni')} Hammer+` : 'Hammer+ bez końca'),
          HS.raw(h('span.shop-pack-price', p.text)),
          forever ? HS.chip('Masz', 'ok', 'check') : buy,
        ),
        'attrs',
      );
    });
    return h(
      'section.card.sm-plus-card',
      h('span.sm-plus-glow', { 'aria-hidden': 'true' }),
      h('div.card-head', h('span.sm-plus-mark', icon('crown')), h('h2.grow', 'Hammer+'), status),
      h('p.sm-plus-what', 'Nosisz całą szafę od razu: peleryny, skrzydła, ubrania, zwierzaki, emotki i skórki przedmiotów. Do tego złota ścieżka sezonu – co z niej weźmiesz, zostaje na zawsze – i codziennie młotki w prezencie. Osobno kupuje się tylko tytuły, edycje limitowane i rzeczy z kodów. Zero przewagi w grze.'),
      plans.length ? h('div.sm-plans', plans) : h('p.muted', 'Hammer+ kupisz teraz na stronie hammerclient.com.'),
      plans.length && !forever
        ? h(
            'p.hint.sm-plus-note',
            icon('info'),
            h('span', h('span', 'Hammer+ trafi na konto'), ' ', HS.raw(h('b', st.account.name)), ' ', h('span', '– sam włączy się w launcherze. Dni dodają się do Hammer+, który już masz.')),
          )
        : null,
      h('button.link-btn', { type: 'button', onclick: () => HS.go('plus') }, 'Co daje Hammer+?', icon('chevron-right')),
    );
  }

  /** The owner's offers – once or every month. */
  function offersCard(st, draw) {
    const offers = offersOf(st);
    if (!offers.length) return null;
    const card = (o) => {
      const buy = o.subscribed
        ? HS.chip('Masz tę subskrypcję', 'ok', 'check')
        : h('button.btn.gold', { type: 'button', 'data-offer': o.id }, icon(monthly(o) ? 'calendar-check' : 'card'), monthly(o) ? 'Subskrybuj' : 'Kup');
      if (!o.subscribed) buy.onclick = () => pay('offer', o, buy, draw);
      return h(
        `div.sm-offer${o.bannerImage ? '.pic' : ''}${monthly(o) ? '.month' : ''}${o.featured ? '.featured' : ''}`,
        { style: looks(o), 'data-offer': o.id },
        o.featured ? ui().fx.ring() : null,
        h(
          'div.sm-offer-art',
          h('span.sb-bg', { 'aria-hidden': 'true' }),
          h('span.sb-shade', { 'aria-hidden': 'true' }),
          ui().fx.embers(o.featured ? 9 : 5, o.id, 120),
          offerIcon(o),
          o.badge ? HS.raw(h('span.sb-badge', o.badge)) : null,
          offerLeft(o),
          monthly(o) ? h('span.sm-offer-kind', icon('calendar-check'), 'co miesiąc') : null,
        ),
        h(
          'div.sm-offer-body',
          HS.raw(h('b.sm-offer-name', o.name)),
          o.line ? HS.raw(h('small.sm-offer-line', o.line)) : null,
          h('div.sb-gives', givesChips(o)),
          h('div.sm-offer-foot', offerPrice(o), buy),
        ),
      );
    };
    return h(
      'section.card.sm-offers-card',
      h('div.card-head', icon('gift'), h('h2.grow', 'Oferty'), h('span.dim', 'Zestawy od nas – płacisz raz albo co miesiąc')),
      h('div.sm-offers', offers.map(card)),
    );
  }

  /** The packs of młotki (the owner's own badge on a pack wins over the flags the launcher puts on). */
  function packsCard(st, draw) {
    const coin = ui().coin;
    const best = st.packs.reduce((a, p) => (p.bonus > (a?.bonus ?? 0) ? p : a), null);
    const packs = st.packs.map((p, i) => {
      const mid = i === 1 && st.packs.length === 3;
      const buy = h('button.btn.primary', { type: 'button', disabled: !st.payments }, icon('card'), 'Kup');
      buy.onclick = () => pay('pack', p, buy, draw);
      return h(
        `div.shop-pack${p === best ? '.best' : ''}${mid ? '.mid' : ''}`,
        { 'data-pack': p.id },
        p === best ? ui().fx.ring() : null,
        p === best ? ui().fx.embers(10, p.id, 210) : null,
        p.badge ? HS.raw(h('span.shop-pack-flag.own', p.badge)) : p === best ? h('span.shop-pack-flag', 'Najlepsza cena') : mid ? h('span.shop-pack-flag.mid', 'Najczęściej wybierana') : null,
        h('div.shop-pack-coins', { 'data-size': String(Math.min(3, i + 1)) }, coin('.xl'), coin('.xl'), coin('.xl')),
        h('b.shop-pack-amount', fmt.num(p.hammers)),
        h('span.shop-pack-unit', fmt.plural(p.hammers, 'młotek', 'młotki', 'młotków')),
        p.bonus ? h('span.shop-pack-bonus', h('b', `+${p.bonus}%`), ' ', h('span', 'młotków gratis')) : h('span.shop-pack-bonus.none', 'Na start'),
        HS.raw(h('span.shop-pack-price', p.text)),
        buy,
      );
    });
    return h(
      'section.card.shop-packs-card',
      h('div.card-head', icon('coins'), h('h2.grow', 'Kup młotki'), h('span.dim.shop-packs-who', h('span', 'Trafią na konto'), ' ', HS.raw(h('b', st.account.name)))),
      st.packs.length ? h('div.shop-packs', packs) : h('p.muted', 'Paczki młotków są teraz niedostępne.'),
      st.payments || !st.packs.length ? null : h('p.cloud-note', icon('info'), 'Płatności są teraz wyłączone – spróbuj później.'),
    );
  }

  /** What is good to know before paying. */
  function factsCard() {
    return h(
      'section.card.sm-facts-card',
      h(
        'ul.shop-facts',
        h('li', icon('card'), h('span', 'Płacisz kartą, Apple Pay albo Google Pay na stronie Stripe – otworzy się w przeglądarce.')),
        h('li', icon('bolt'), h('span', 'Młotki, Hammer+ i oferty są na Twoim koncie po kilku sekundach. Masz je na każdym komputerze.')),
        h('li', icon('refresh'), h('span', 'Paczki, plany Hammer+ i oferty jednorazowe nic nie odnawiają. Subskrypcja odnawia się co miesiąc, dopóki jej nie anulujesz – jednym kliknięciem tutaj.')),
        h('li', icon('shield'), h('span', 'Za młotki kupujesz tylko wygląd, nigdy przewagę w grze.')),
      ),
      h(
        'button.link-btn',
        { type: 'button', onclick: () => HS.open(`${state.info?.config?.website ?? 'https://hammerclient.com'}/regulamin#mlotki`) },
        'Zasady młotków, Sklepu i subskrypcji',
        icon('external'),
      ),
    );
  }

  /** The wallet's history. */
  function historyCard(st) {
    const { coins, entryOf } = ui();
    const WHY = {
      pack: ['card', 'Paczka młotków'],
      daily: ['gift', 'Codzienne młotki z Hammer+'],
      buy: ['bag', null],
      gift: ['gift', null],
      taken: ['undo', null],
      creator: ['star', 'Nagroda za Twój kod twórcy'],
      season: ['fire', null],
      reforge: ['hammer', null],
      event: ['bolt', 'Nagroda za misję'], // „Wydarzenia”: zagraj 30 minut …
      present: ['gift', null], // „Prezent dla Steve: Kapelusz” – bought for a friend
    };
    const row = (l) => {
      const e = l.key ? entryOf(l.key) : null;
      const label = WHY[l.why]?.[1];
      // „Kod twórcy STREAM10” → the code goes on the small line, before the time (a long code never pushes the amount away)
      const code = l.why === 'creator' ? /([A-Z0-9_-]{4,24})$/.exec(l.text)?.[1] : null;
      const when = l.at ? fmt.ago(l.at) : '';
      const toWhom = l.why === 'present' ? /^Prezent dla (\w{1,16})(?::|$)/.exec(l.text)?.[1] : null;
      const name = l.why === 'reforge' ? h('b.ellipsis', h('span', 'Przekuwanie'), e ? [': ', h('span', ui().nameText(e))] : null) : l.why === 'present' && toWhom ? h('b.ellipsis', h('span', 'Prezent dla'), ' ', HS.raw(h('span', toWhom)), e ? [': ', h('span', ui().nameText(e))] : null) : e ? h('b.ellipsis', ui().nameText(e)) : label ? h('b.ellipsis', label) : l.why === 'season' ? h('b.ellipsis', { title: l.text }, l.text) : HS.raw(h('b.ellipsis', l.text));
      return h(
        `div.shop-hist-row${l.d > 0 ? '.in' : '.out'}`,
        h('span.shop-hist-ico', icon(WHY[l.why]?.[0] ?? 'receipt')),
        h('div.grow', name, code ? h('small.ellipsis', HS.raw(h('span.shop-hist-code', code)), when ? h('span.shop-hist-when', when) : null) : h('small', when)),
        h('span.shop-hist-amt', l.d > 0 ? '+' : '−', coins(Math.abs(l.d))),
      );
    };
    return h(
      'section.card.shop-hist-card',
      h('div.card-head', icon('receipt'), h('h2.grow', 'Historia portfela'), coins(st.hammers)),
      st.history.length ? h('div.shop-hist', st.history.map(row)) : h('p.muted', 'Tu zobaczysz każdy zakup, paczkę i odebrane młotki.'),
    );
  }

  /**
   * „Mam kod” (the owner, 19 December, with a screenshot of this tab: „jak komuś dam kod do Hammer+, to nie ma gdzie
   * go wpisać … nad tym linkiem do zapraszania dodaj ten mam kod … w tym można tylko wpisać kod do Hammer+ lub na
   * młotki”). Two kinds of code only:
   *   – a Hammer+ code HP1.… – checked here like on the Hammer+ page (plus.js, api.plus.activate – no internet needed),
   *   – a code for młotki or Hammer+ from a giveaway, a contest or the team (a gift code – hammershop-bot
   *     src/web/giftcodes.js), taken by the website with from: 'shop'; it refuses any other code BEFORE using it and
   *     says where it goes (looks and items: Szafa → „Mam kod”; a creator / promo code: the window before paying).
   * What the website or the code said stays under the field while the page draws itself again (codeNote).
   */
  let codeNote = null; // { ok, text, account, at }
  let codeDraft = null; // { account, text } – what is typed stays when the page draws itself again (Hammer+ switched on, a refresh)
  const NOTE_MS = 60_000;
  /** The Szafa on one of its tabs (views/skin.js HS.skinUi). */
  const wardrobe = (to) => (HS.skinUi?.open ? HS.skinUi.open(to) : HS.go('skin'));
  function codeCard(st, draw) {
    const input = h('input.input.sm-mycode-input', { maxLength: 400, placeholder: 'HP1.… albo HG-…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Kod na Hammer+ albo na młotki' });
    const said = h('p.shop-code-error', { hidden: true, role: 'alert' });
    const got = h('p.sm-mycode-got', { hidden: true, role: 'status' });
    const note = codeNote && codeNote.account === st?.account?.id && Date.now() - codeNote.at < NOTE_MS ? codeNote : null;
    if (note) Object.assign(note.ok ? got : said, { textContent: note.text, hidden: false });
    if (codeDraft?.account === st?.account?.id) input.value = codeDraft.text;
    input.addEventListener('input', () => {
      // a code for młotki is written in capitals; a Hammer+ code (HP1.…) stays as it was pasted – its letters count
      if (!/^hp1\./i.test(input.value)) {
        const at = input.selectionStart;
        input.value = input.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        input.setSelectionRange(at, at);
      }
      codeDraft = { account: st?.account?.id, text: input.value };
      said.hidden = true;
      codeNote = null;
    });
    const used = () => ((input.value = ''), (codeDraft = null));
    const tell = (ok, text) => {
      codeNote = { ok, text, account: st?.account?.id, at: Date.now() };
      Object.assign(ok ? got : said, { textContent: text, hidden: false });
      (ok ? said : got).hidden = true;
      if (!got.isConnected && document.querySelector('.sm-mycode-card')) HS.refreshView(); // the page drew itself again meanwhile (Hammer+ switched on or off) – the note goes there
    };
    const fresh = () =>
      ui()
        .load({ force: true })
        .then(() => HS.afterPress(draw))
        .catch(() => {});
    const go = h('button.btn.gold', { type: 'submit' }, icon('check'), 'Użyj kodu');
    const paste = h('button.btn.ghost.icon', { type: 'button', title: 'Wklej kod ze schowka', 'aria-label': 'Wklej kod ze schowka' }, icon('paste'));
    paste.onclick = async () => {
      const text = await attempt(() => api.plus.paste());
      if (text === undefined) return;
      if (!text) return void HS.toast('info', 'Schowek jest pusty – skopiuj kod z wiadomości i spróbuj jeszcze raz.');
      input.value = text;
      input.dispatchEvent(new Event('input'));
      input.focus();
    };
    const form = h('form.sm-mycode-form', input, paste, go);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const typed = input.value.trim();
      if (!typed) return input.focus();
      codeNote = null;
      said.hidden = true;
      got.hidden = true;
      // (the answer may come after the page drew itself again – the new card shows it, see tell)
      HS.busy(go, async () => {
        try {
          if (/^hp1\./i.test(typed)) {
            const res = await api.plus.activate(typed);
            if (!res?.active) throw new Error(res?.text || 'Ten kod Hammer+ nie działa.');
            HS.sound?.play?.('success');
            used();
            tell(true, `Hammer+ jest aktywny ${HS.plusUi.until(res)}. Miłej zabawy!`);
            await HS.setPlus(res);
            fresh();
            return;
          }
          if (!/^[A-Z0-9_-]{4,24}$/.test(typed)) throw new Error('Kod Hammer+ zaczyna się od „HP1.”, a kod na młotki ma od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
          const res = await api.codes.redeem(typed, { from: 'shop' });
          HS.sound?.play?.('success');
          used();
          if (res?.gift) {
            tell(true, HS.codeGift.summary(res.gift));
            HS.codeGift.show(res.gift, { inShop: true, onWardrobe: (t) => (t?.kind === 'item' ? wardrobe('codes') : HS.skinUi.open(...HS.skinUi.whereOf(t.kind))) });
          } else if (res?.item) {
            // (a website from before this card takes any code – what it gave is the account's all the same)
            tell(true, `Odebrane: ${res.item.name} – znajdziesz to w Szafie → „Mam kod”.`);
          } else tell(true, 'Kod przyjęty.');
          fresh();
        } catch (err) {
          // the website's own sentence, under the field – the player reads it where they typed
          tell(false, err?.message ?? String(err));
          input.focus();
        }
      });
      return undefined;
    });
    const toSkin = h('button.link-btn', { type: 'button', onclick: () => wardrobe('codes') }, 'Szafa → „Mam kod”');
    return h(
      'section.card.sm-mycode-card',
      h('span.codes-shine', { 'aria-hidden': 'true' }),
      h('div.card-head', icon('key'), h('h2.grow', 'Mam kod')),
      h('p.sm-mycode-lead', 'Masz kod na Hammer+ albo na młotki – z giveawayu, konkursu albo od nas? Wpisz go tutaj.'),
      form,
      said,
      got,
      h('p.sm-mycode-hint', h('span', 'Trafi na konto:'), ' ', st?.account?.name ? HS.raw(h('b', st.account.name)) : h('b', 'wybrane w launcherze'), h('span', '. Kod na wygląd wpiszesz w'), ' ', h('span.stick', toSkin, ','), ' ', h('span', 'a kod twórcy – w okienku przed płatnością.')),
    );
  }

  /**
   * The tab: Hammer+, the offers and the packs on the left; the subscriptions, „Mam kod” (Hammer+ and młotki only – the
   * owner, 19 December), „Zaproś znajomego” right under it and the wallet beside them. (Creator and promo codes are
   * typed in the window before paying – the owner, 18 December.)
   */
  function tab({ draw }) {
    const st = current();
    const website = String(state.info?.config?.website ?? 'https://hammerclient.com').replace(/\/+$/, '');
    const invite = HS.plusUi?.referralCard?.(website, { forever: st.plusUntil === 0 }) ?? null;
    return h('div.shop-money', h('div.sm-main', plusCard(st, draw), HS.passUi.card(draw), offersCard(st, draw), packsCard(st, draw)), h('div.sm-side', subsCard(st), codeCard(st, draw), invite, factsCard(), historyCard(st)));
  }

  /** The page: the head with the wallet on it, then the tab's cards. */
  function render(root) {
    let alive = true;
    let failed = null;
    const body = h('div');
    const head = h('div.page-head');
    function draw() {
      if (!alive) return;
      const st = current();
      const signed = state.account && !state.account.needsLogin;
      clear(
        head,
        h('div', h('h1', 'Hammer+ i młotki'), h('p', 'Hammer+, battle pass, oferty i paczki młotków – i kody, które coś dają.')),
        st ? h('div.actions', ui().supportButton(draw), h('div.shop-wallet.glass.pill', ui().coins(st.hammers)), h('button.btn.icon', { type: 'button', title: 'Odśwież', 'aria-label': 'Odśwież', onclick: () => reload(true) }, icon('refresh'))) : null,
      );
      if (!signed) return void clear(body, h('div.card', HS.empty('store', 'Zaloguj się, żeby wejść do Sklepu', 'Młotki i zakupy są przypisane do Twojego konta Minecraft – po zalogowaniu masz je na każdym komputerze.', h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft'))));
      if (st) return void clear(body, ui().supportEnded(draw), tab({ draw }));
      if (failed) return void clear(body, h('div.card', HS.empty('warning', 'Sklep jest teraz niedostępny', failed, h('button.btn', { onclick: () => reload(true) }, icon('refresh'), 'Spróbuj ponownie'))));
      return void clear(body, h('div.skeleton', { style: { height: '420px' } }));
    }
    async function reload(force = false) {
      failed = null;
      draw();
      try {
        await Promise.all([ui().loadLists(), ui().load({ force }), HS.seasonUi.load({ force }).catch(() => null)]); // (the season: its battle pass)
      } catch (err) {
        failed = err.message;
        if (force && current() && alive) HS.toast('warning', err.message, 6000);
      }
      HS.afterPress(draw);
    }
    clear(root, h('div.page.shop-page.money-page', head, body));
    reload();
    const offs = [HS.bus.calm('hammers', draw), HS.bus.calm('limited', draw), HS.bus.calm('season', draw), HS.bus.calm('accounts', draw)];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }
  HS.views.money = { title: 'Hammer+ i młotki', icon: 'crown', parent: 'shop', scene: 'sklep', lively: false, render };

  HS.shopPlus = { banner, tab, stop, payDialog, pay };
})();
