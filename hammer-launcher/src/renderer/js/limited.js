'use strict';
/* „Edycja limitowana” – a thing that can be got only until a date (the website's hammershop-bot/src/web/limited.js); after
   it only who made it in time has it. Here: where an edition { until, from? } stands, the countdown in words („2 dni 5 h”,
   the last hour in minutes) and one quiet clock for every countdown on the page. The Sklep (views/shop.js,
   views/shopplus.js) and the wardrobe (views/skin.js) use it.

   The website's clock decides, not the computer's: `state.hammers.skew` is how far the two are apart (main: hammers.js), so
   a wrong clock in Windows neither hides a thing nor shows one that is gone. When an edition starts or ends while a page is
   open, HS.bus says 'limited' – the pages draw themselves again at once – and the Sklep is asked again a moment later (each
   launcher a different moment, so the website is not asked by everybody in the same second). */

(() => {
  const { h, icon, fmt, bus, state } = HS;
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const EVERY_MS = 20_000; // the countdowns say minutes at most – no need to look more often
  const LONGEST_WAIT = 6 * HOUR; // a timer is set anew at least this often (a sleeping laptop, setTimeout's own limit)

  /** Now by the website's clock. */
  const clock = () => Date.now() + (state.hammers?.skew ?? 0);
  /** 'waits' (still to come) | 'runs' | 'over' – null for a thing without an edition. */
  function stateOf(edition, now = clock()) {
    if (!edition?.until) return null;
    if (now >= edition.until) return 'over';
    return edition.from && now < edition.from ? 'waits' : 'runs';
  }
  /** Can it be got now, as far as its edition goes? */
  const open = (edition) => [null, 'runs'].includes(stateOf(edition));

  /** The time left in words: „2 dni 5 h”, „5 h 12 min”, the last hour „48 min”. short: only the biggest part. */
  function words(ms, short = false) {
    const minutes = Math.max(1, Math.ceil(ms / MINUTE));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const rest = minutes % 60;
    if (days) return `${fmt.count(days, 'dzień', 'dni', 'dni')}${hours && !short ? ` ${hours} h` : ''}`;
    if (hours) return `${hours} h${rest && !short ? ` ${rest} min` : ''}`;
    return `${rest || 60} min`;
  }
  /** The last day is said in a warmer colour, the last hour in the warmest. */
  const heat = (ms) => (ms <= HOUR ? 'hot' : ms <= DAY ? 'warm' : '');
  /** „31 grudnia, 18:00” – another year is named: „31 grudnia 2027, 18:00”. In the window's language and time. */
  const moment = (ms) => `${new Date(ms).getFullYear() === new Date().getFullYear() ? fmt.day(ms) : fmt.date(ms)}, ${fmt.time(ms)}`;

  /** The number that counts down by itself: <b data-until=…>2 dni 5 h</b>. */
  function number(until, short = false) {
    const left = until - clock();
    return h('b.lim-num', { 'data-until': String(until), ...(short && { 'data-short': '1' }) }, words(left, short));
  }
  /** „⏳ Jeszcze 2 dni 5 h” – a line under a price. */
  const countdown = (until, cls = '') => h(`span.lim-left${heatClass(until)}${cls}`, { title: `Do ${moment(until)}` }, icon('clock'), h('span', 'Jeszcze'), number(until));
  /** The small mark on a tile's picture: „⏳ 2 dni”. */
  const mark = (until) => h(`span.lim-mark${heatClass(until)}`, { title: `Edycja limitowana – do zdobycia do ${moment(until)}` }, icon('clock'), number(until, true));
  /** The badge of a limited thing. */
  const badge = () => h('span.shop-badge.lim', { title: 'Edycja limitowana – do zdobycia tylko do wyznaczonego dnia' }, icon('clock'), 'Limitowana');
  function heatClass(until) {
    const hot = heat(until - clock());
    return hot ? `.${hot}` : '';
  }

  /** Every countdown on the page is written anew – text only, no animation; nothing while the window is not looked at. */
  function tick() {
    if (document.hidden) return;
    for (const el of document.querySelectorAll('.lim-num[data-until]')) {
      const left = Number(el.dataset.until) - clock();
      const text = words(left, Boolean(el.dataset.short));
      if (el.said !== text) el.textContent = el.said = text; // (its own words are compared – on the page they may be English)
      const box = el.closest('.lim-left,.lim-mark,.lim-box');
      if (box) for (const c of ['warm', 'hot']) box.classList.toggle(c, heat(left) === c);
    }
  }
  setInterval(tick, EVERY_MS);
  document.addEventListener('visibilitychange', tick);

  /** The next moment something starts or ends in what the Sklep last said (ms by the website's clock) – null: nothing. */
  function nextChange(st = state.hammers, now = clock()) {
    if (!st) return null;
    const all = [...Object.values(st.limited ?? {}), ...(st.catalogue ?? []).map((e) => e.limited).filter(Boolean), ...(st.offers ?? []).filter((o) => o.endsAt).map((o) => ({ until: o.endsAt }))];
    const times = all.flatMap((x) => [x.from, x.until]).filter((t) => t && t > now);
    return times.length ? Math.min(...times) : null;
  }
  let timer = null;
  let asking = null;
  /** Waits for that moment: the pages draw themselves again at once, the Sklep is asked again a little later. */
  function watch() {
    clearTimeout(timer);
    const at = nextChange();
    if (!at) return;
    timer = setTimeout(() => {
      if (clock() < at) return watch();
      bus.emit('limited');
      clearTimeout(asking);
      asking = setTimeout(() => HS.shopUi?.load({ force: true }).catch(() => {}), 2000 + Math.random() * 20_000);
      return watch();
    }, Math.min(LONGEST_WAIT, Math.max(50, at - clock() + 50)));
  }
  bus.on('hammers', watch);

  HS.limited = { clock, stateOf, open, words, heat, moment, countdown, mark, badge, number, nextChange, tick };
})();
