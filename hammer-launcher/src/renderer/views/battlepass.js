'use strict';
/* „Battle pass” – the golden path of the season that runs, for młotki, without Hammer+ (the owner, 31 December; main: season.js buyPass; the website:
   hammershop-bot/src/web/battlepass.js, where the price and a promotion come from). It opens this one season's golden path – the levels one has
   already too – and nothing else of Hammer+. Used by the page of the season (season.js), Graj's bar and „Hammer+ i młotki” (shopplus.js).

     HS.passUi.offer()          { price, full?, percent?, until? } when this account can buy it now – else null
     HS.passUi.price(cost)      the price as it stands everywhere: „600 420 🔨 −30%”
     HS.passUi.dialog(onDone)   the window before the młotki go; onDone() after it was bought */

(() => {
  const { api, h, clear, icon, fmt, attempt } = HS;
  const ui = () => HS.shopUi;
  const seasonUi = () => HS.seasonUi;
  const LEVELS = 30;

  /** What a pass costs while its promotion runs – past its end the full price, also before the website was asked again. */
  function costOf(s) {
    const cost = s?.pass;
    if (!cost) return null;
    return cost.full && cost.until && cost.until <= seasonUi().now() ? { price: cost.full } : cost;
  }
  /** Can this account buy it now? Only while the golden path of the season that runs is closed. */
  function offer() {
    const st = seasonUi().current();
    return st?.season && st.me && !st.me.plus && seasonUi().now() < st.season.until ? costOf(st.season) : null;
  }
  const price = (cost, cls = '') => h(`span.bp-price${cls}`, cost.full ? h('s', fmt.num(cost.full)) : null, ui().coins(cost.price), cost.full ? HS.raw(h('i.bp-off', `−${cost.percent}%`)) : null);
  /** „Promocja jeszcze 2 dni 4 h” */
  const promoLeft = (cost) => (cost.full && cost.until ? h('span.bp-left', icon('clock'), h('span', `Promocja jeszcze ${HS.limited.words(Math.max(0, cost.until - seasonUi().now()))}`)) : null);

  /** The biggest things of the golden path: level 30, then the pet, the cape, the weapon … */
  function best(s) {
    const order = ['wings', 'pet', 'cape', 'sword', 'trident', 'axe', 'aura', 'entrance', 'halo', 'back'];
    const things = s.levels.flatMap((l) => l.plus.map((r) => ({ r, level: l.level }))).filter((x) => x.r.type !== 'hammers');
    const rank = (x) => (x.level === LEVELS ? -1 : order.includes(x.r.kind) ? order.indexOf(x.r.kind) : 99);
    return things.sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  }

  function dialog(onDone = () => {}) {
    const st = seasonUi().current();
    const s = st?.season;
    const cost = offer();
    if (!s || !cost) return null;
    const me = st.me;
    const has = ui().current()?.hammers ?? 0;
    const short = Math.max(0, cost.price - has);
    const all = s.levels.reduce((n, l) => n + l.plus.length, 0);
    const back = s.levels.flatMap((l) => l.plus).filter((r) => r.type === 'hammers').reduce((n, r) => n + r.amount, 0);
    const shown = best(s);
    const point = (ic, title, note) => h('li', h('span.bp-ico', icon(ic)), h('span', h('b', title), note ? h('small', note) : null));
    const buy = h('button.btn.gold.bp-buy', { type: 'button', disabled: short > 0 }, h('span', 'Kup za'), ui().coins(cost.price));
    const m = HS.modal({
      title: 'Battle pass',
      icon: 'crown',
      wide: true,
      body: h(
        'div.bp',
        { style: { '--s1': s.colors[0], '--s2': s.colors[1] } },
        h(
          'div.bp-top',
          h('span.bp-rays', { 'aria-hidden': 'true' }),
          ui().fx.embers(16, `pass-${s.n}`, 260),
          h('div.bp-name', h('small', `Sezon ${s.n}`), h('b', s.name), price(cost, '.big'), promoLeft(cost)),
          h('div.bp-prizes', shown.map((x, i) => h(`span.slot.gold.bp-prize${i === 0 ? '.first' : ''}`, { title: `${seasonUi().nameOf(x.r)} – poziom ${x.level}` }, seasonUi().pic(x.r, i === 0 ? 76 : 44))), all > shown.length ? h('span.bp-more', `+${all - shown.length}`) : null),
        ),
        h(
          'ul.bp-list',
          point('crown', 'Cała złota ścieżka tego sezonu', `Nagroda na każdym z ${LEVELS} poziomów – razem ${fmt.count(all, 'nagroda', 'nagrody', 'nagród')}`),
          me.locked ? point('gift', `${fmt.count(me.locked, 'nagroda czeka', 'nagrody czekają', 'nagród czeka')} już teraz`, 'Z poziomów, które masz wbite – odbierzesz je od razu') : null,
          back ? point('coins', `${fmt.num(back)} młotków wraca do Ciebie`, 'Tyle jest na złotej ścieżce, gdy wbijesz wszystkie poziomy') : null,
          point('calendar-check', `Działa do ${seasonUi().lastDay(s.until)}`, 'Co odbierzesz, zostaje na zawsze. Czego nie odbierzesz, dostaniesz na koniec sezonu'),
        ),
        h('p.bp-note', icon('info'), h('span', 'To nie jest Hammer+: nie daje rzeczy ze Sklepu, więcej XP ani codziennych młotków. Hammer+ ma złotą ścieżkę w sobie.')),
        h(
          `p.bp-wallet${short ? '.short' : ''}`,
          h('span', 'Masz'), ' ', ui().coins(has), ' ',
          short ? h('span', '– brakuje Ci') : h('span', '– zostanie Ci'), ' ', ui().coins(short || has - cost.price),
        ),
      ),
      foot: [
        h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'),
        h('button.btn', { type: 'button', onclick: () => (m.close(), ui().openPacks()) }, icon(short ? 'coins' : 'crown'), short ? 'Kup młotki' : 'Zobacz Hammer+'),
        buy,
      ],
    });
    buy.onclick = () =>
      HS.busy(buy, async () => {
        const res = await attempt(() => api.season.buyPass(cost.price)); // (the price on this very button: never more is taken)
        m.close();
        if (!res) return void seasonUi().ask(); // (another price now: the page shows it)
        HS.sound?.play?.('success');
        const waiting = res.state?.me?.waiting ?? 0;
        HS.toast('ok', waiting ? `Battle pass odblokowany! ${fmt.count(waiting, 'nagroda czeka', 'nagrody czekają', 'nagród czeka')} na Ciebie.` : 'Battle pass odblokowany! Złota ścieżka jest Twoja do końca sezonu.', 7000, HS.nav?.current?.() === 'season' ? undefined : { label: 'Zobacz', onClick: () => HS.go('season') });
        const given = res.bought.support;
        if (given) HS.toast('ok', `Twój zakup wsparł ${given.creator}: +${fmt.num(given.amount)} ${fmt.plural(given.amount, 'młotek', 'młotki', 'młotków')} dla twórcy.`, 5000);
        seasonUi().gained(res.bought.season);
        seasonUi().took(res.state);
        onDone();
      });
    return m;
  }

  /** The card of „Hammer+ i młotki”: the pass of the season that runs, or that one has it. null: no season, not sold, Hammer+ covers it. */
  function card(draw) {
    const st = seasonUi().current();
    const s = st?.season;
    const cost = offer();
    if (!s || (!cost && !st.me?.pass)) return null;
    const shown = best(s);
    return h(
      'section.card.bp-card',
      { style: { '--s1': s.colors[0], '--s2': s.colors[1] } },
      h('span.bp-card-glow', { 'aria-hidden': 'true' }),
      cost?.full ? ui().fx.ring() : null,
      h('div.bp-card-prizes', { 'aria-hidden': 'true' }, shown.map((x, i) => h(`span.slot.gold.bp-prize${i === 0 ? '.first' : ''}`, seasonUi().pic(x.r, i === 0 ? 52 : 34)))),
      h(
        'div.bp-card-text',
        h('h2', 'Battle pass'),
        h('p', h('span', `Sezon ${s.n}`), ' · ', h('span', s.name)),
        h('small', cost ? 'Cała złota ścieżka tego sezonu bez Hammer+' : 'Złota ścieżka jest Twoja do końca sezonu'),
        cost ? promoLeft(cost) : null,
      ),
      cost ? h('div.bp-card-buy', price(cost), h('button.btn.gold', { type: 'button', onclick: () => dialog(draw) }, icon('crown'), 'Kup')) : HS.chip('Masz', 'ok', 'check'),
    );
  }

  HS.passUi = { offer, costOf, price, promoLeft, dialog, card };
})();
