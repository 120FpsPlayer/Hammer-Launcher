'use strict';
/* „Wydarzenie”: a plate in the corner of Graj – what goes on right now and what it gives (main: eventnow.js; the website draws the small missions
   by itself and the owner adds his own). HS.eventUi.plate() – the element, or null when nothing goes on or the player closed it.
   What is closed stays closed until another event. */

(() => {
  const { h, icon, fmt, api } = HS;
  let known = null;
  const clock = () => Date.now() + (known?.skew ?? 0);
  const hour = (ms) => new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(ms);
  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  const until = (ms) => (sameDay(ms, clock()) ? `do ${hour(ms)}` : `do ${fmt.date(ms)}, ${hour(ms)}`);

  /** What it gives, as chips: młotki, XP, twice the XP. */
  function gives(reward) {
    if (!reward) return null;
    return h(
      'span.ev-gives',
      reward.hammers ? h('span.ev-give', HS.shopUi.coins(reward.hammers)) : null,
      reward.xp ? h('span.ev-give.xp', `+${fmt.num(reward.xp)} XP`) : null,
      reward.double ? h('span.ev-give.xp', `${reward.double}× XP`) : null,
    );
  }

  function plate() {
    const e = known?.event;
    if (!e || clock() >= e.until || clock() < e.from || (HS.state.settings?.eventClosed || '') === e.id) return null;
    const done = Boolean(e.me?.done);
    const pct = e.minutes ? Math.round((100 * (e.me?.minutes ?? 0)) / e.minutes) : 0;
    const close = h('button.ev-close', { type: 'button', title: 'Ukryj', 'aria-label': 'Ukryj wydarzenie', onclick: () => ((HS.state.settings.eventClosed = e.id), el.remove(), api.settings.set({ eventClosed: e.id }).catch(() => {})) }, icon('close'));
    const el = h(
      `section.glass.ev-plate.k-${e.kind}${done ? '.done' : ''}`,
      { 'data-event': e.id, 'aria-label': 'Wydarzenie' },
      h('span.ev-icon', { 'aria-hidden': 'true' }, icon(done ? 'check' : e.kind === 'info' ? 'bullhorn' : e.kind === 'double' ? 'bolt' : 'gift')),
      h(
        'div.ev-main',
        h('div.ev-head', HS.raw(h('b.ellipsis', e.title)), h('small', done ? 'Zrobione!' : until(e.until))),
        e.minutes
          ? h('div.ev-bar', h('div.progress', { role: 'progressbar', 'aria-valuenow': String(done ? 100 : pct), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: { '--w': `${done ? 100 : pct}%` } })), h('small', done ? 'Nagroda jest na Twoim koncie' : `${e.me?.minutes ?? 0} z ${e.minutes} min`))
          : e.text ? h('p.ev-text', e.text) : null,
      ),
      gives(done && (e.me.hammers || e.me.xp) ? { hammers: e.me.hammers, xp: e.me.xp } : e.reward),
      close,
    );
    return el;
  }

  api.on('event:update', (st) => {
    known = st;
    HS.bus.emit('event');
  });
  const start = async () => {
    known = (await api.event?.state?.().catch(() => null)) ?? known;
    if (known) HS.bus.emit('event');
  };
  start();
  HS.eventUi = { plate, state: () => known };
})();
