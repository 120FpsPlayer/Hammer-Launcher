'use strict';

/* Cofnij: everything the app has changed, one by one or all at once. */
HB.pages.history = (root) => {
  const { el, state, call, clear, count, when, bus } = HB;
  const body = el('div.two');
  const right = el('div.right');
  const top = HB.head('history', 'Cofnij', 'Zanim coś zmienimy, zapisujemy, jak było. Wraca dokładnie to, co miałeś.');
  top.append(right);
  root.append(top, body);
  const title = (id) => state.tweaks?.find((t) => t.id === id)?.title ?? ({ dns: 'DNS', upcap: 'Miejsce na łączu dla gry' }[id] ?? (id.startsWith('gfx:') ? `Grafika w ${state.games.find((g) => g.id === id.slice(4))?.name ?? 'grze'}` : id));
  function after(r) {
    state.tweaks = r.tweaks;
    bus.emit('tweaks');
    if (r.failed.length) HB.toast('Nie wszystko wróciło', r.failed.map((f) => `${title(f.id)}: ${f.why}`).join(' '), 'bad');
    else HB.toast('Cofnięte', r.theirs ? 'Część ustawień ktoś zmienił po nas, więc zostały nowsze.' : '', 'good');
    if (r.done.some((id) => state.tweaks?.find((t) => t.id === id)?.restart === 'pc')) HB.toast('Uruchom komputer ponownie', 'Część ustawień wróci dopiero po restarcie.');
    if (r.done.includes('dns') && state.facts.nic) state.facts.nic.dnsOurs = false;
    draw(r.history);
  }
  function draw(h) {
    const gfx = h.graphics ?? [];
    const n = h.ours.length + gfx.length;
    clear(right, n > 0 && HB.button('', 'Cofnij wszystko', async () => {
      if (!(await HB.ask('Cofnąć wszystkie zmiany?', `${count(n, 'ustawienie wróci', 'ustawienia wrócą', 'ustawień wróci')} do tego, co było przed Boostem.${h.ours.some((t) => t.admin) ? ' Windows raz zapyta o zgodę.' : ''}`, 'Cofnij wszystko'))) return;
      after(await call('revert', { ids: null }));
      state.gfx = await call('graphics').catch(() => state.gfx);
      bus.emit('gfx');
    }));
    clear(body, el('section.panel', el('h2', n ? `Zmienione przez Boost: ${n}` : 'Nic nie jest zmienione'), !n && el('p', 'Windows jest taki, jaki był.'), el('div.things', { css: { 'margin-top': '12px' } }, gfx.map((g) => el('div.thing', el('span'), el('div', el('b', `Grafika w ${g.name}`), el('p', 'Wrócą Twoje ustawienia. To, co zmieniłeś w grze później, zostanie.')), el('span'), HB.button('.sm', 'Cofnij', async () => {
      state.gfx = { ...state.gfx, [g.id]: await call('configRestore', { game: g.id }) };
      bus.emit('gfx');
      HB.toast('Cofnięte', `Grafika w ${g.name} jest taka, jak przedtem.`, 'good');
      draw(await call('history'));
    }))), h.ours.map((t) => el('div.thing', el('span'), el('div', el('b', t.title), el('details', { css: { 'margin-top': '2px' } }, el('summary', 'Szczegóły'), el('ul.keys', t.changes.map((c) => el('li', el('b', `${c.name}: ${c.before ?? '–'} → ${c.to}`), c.where))))), el('span.tag', when(t.at)), HB.button('.sm.quiet', 'Cofnij', async () => after(await call('revert', { ids: [t.id] }))))))),
      el('section.panel', el('h2', 'Dziennik'), el('ul.log', h.log.slice(0, 40).map((e) => el('li', el('time', when(e.at)), el('div', e.ids.length > 0 && `${e.what === 'on' ? 'Włączone' : 'Cofnięte'}: ${e.ids.map(title).join(', ')}`, e.failed && el('div.no', `Nie udało się: ${e.failed.map((f) => title(f.id)).join(', ')}`))))), !h.log.length && el('p', 'Jeszcze pusto.')));
  }
  call('history').then(draw, HB.oops);
};
