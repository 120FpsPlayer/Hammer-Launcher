'use strict';

/* Start, laid out like „Graj” in Hammer Launcher: the waves (they race while BOOST works or a game starts), one sentence on how this
   computer stands, glass on the right – the computer and what holds it back – and the dock: the game, how much is done, the big button. */
HB.pages.start = (root) => {
  const { el, state, icon, line, clear, bus, num, time } = HB;
  root.className = 'page start';
  const say = el('section.say');
  const side = el('aside.side');
  const dock = el('section.dock.glass');
  root.append(say, side, dock);
  let busy = null; // { title, i, of, admin }

  const favourite = () => state.games.find((g) => g.id === state.settings.last) ?? [...state.games].sort((a, b) => (state.played[b.id]?.seconds ?? 0) - (state.played[a.id]?.seconds ?? 0))[0] ?? null;

  async function boost() {
    if (busy || state.session) return;
    try {
      await HB.boost((s) => {
        busy = { ...s, title: s.title ?? state.tweaks.find((t) => t.id === s.id)?.title };
        draw();
      }, favourite());
    } catch (err) {
      HB.oops(err);
    }
    if (busy) setTimeout(() => ((busy = null), draw()), 1200);
  }
  const play = () => HB.play(favourite());

  function words() {
    const todo = HB.todo().length;
    const s = state.session;
    if (s) return [el('span.overline', 'Boost działa'), el('h1', el('em', s.name), ' ma teraz całą moc'), el('ul.doing', s.done.map((d) => el(`li${d.ok ? '' : '.no'}`, d.text)))];
    if (busy) return [el('span.overline', 'Start'), el('h1', 'Rozpędzam komputer'), el('p', busy.admin ? 'Windows pyta o zgodę. Kliknij „Tak” w jego oknie.' : `${busy.title}…`)];
    if (state.failed) return [el('span.overline', 'Twój komputer'), el('h1', 'Nie udało się go sprawdzić'), el('p', state.failed), el('div.acts', HB.button('.hot', 'Spróbuj ponownie', () => HB.look()))];
    if (!state.known || !state.tweaks) return [el('span.overline', 'Chwila'), el('h1', 'Sprawdzam Twój komputer'), el('p', 'Procesor, kartę, pamięć, monitor, internet i gry.')];
    if (todo) return [el('span.overline', 'Twój komputer'), el('h1', el('em', String(todo)), ` ${HB.forms(todo, 'ustawienie czeka', 'ustawienia czekają', 'ustawień czeka')} na włączenie`), el('p', 'Najpierw zobaczysz listę, a każdą zmianę możesz cofnąć. Grać możesz też bez nich.')];
    const g = favourite();
    if (HB.gfxTodo(g)) return [el('span.overline', 'Został jeden krok'), el('h1', 'Grafika w ', el('em', g.name)), el('p', 'Windows jest gotowy. Teraz najwięcej FPS zyskasz w ustawieniach samej gry.'), el('div.acts', HB.button('.hot', 'Ustaw grafikę', boost))];
    return [el('span.overline', 'Twój komputer'), el('h1', 'Gotowy do gry'), el('p', 'Wszystko, co mu pomaga, jest włączone.')];
  }
  const row = (k, v, low = false) => v && el(`div${low ? '.low' : ''}`, el('dt', k), el('dd', { title: v }, v));
  function glass() {
    if (!state.known) return [];
    const f = state.facts ?? {};
    const main = f.screens?.find((s) => s.main) ?? f.screens?.[0];
    const n = f.nic;
    const list = state.findings;
    return [
      el('section.panel.specs', el('h2', f.laptop ? 'Twój laptop' : 'Twój komputer'), el('dl', row('Karta', f.gpu?.name), row('Procesor', f.cpu?.name),
        row('Pamięć', f.ramGb ? `${f.ramGb} GB${f.ram?.now ? ` · ${f.ram.now} MHz` : ''}` : null), row('Monitor', main ? `${main.w}×${main.h} · ${main.hz} Hz` : null),
        row('Internet', n ? `${{ wifi: 'Wi-Fi', cable: 'Kabel', other: 'Połączony' }[n.kind]}${n.mbps && n.kind !== 'other' ? ` · ${num(n.mbps)} Mb/s` : ''}` : 'Brak', true), row('System', f.os?.name, true))),
      list.length > 0 && el('section.panel.finds', el('header', el('h2', 'Co go trzyma'), el('span.tag.warn', String(list.length))), el('ul', list.map((x) => el(`li.find.soft${x.level === 'big' ? '.big' : ''}`, el('b', x.title), HB.proof(x.proof), el('p', x.text), el('div.acts', HB.fixButton(x), HB.doneButton(x)))))),
    ];
  }
  function chooser(e) {
    HB.menu(e.currentTarget, [...state.games.map((g) => ({ label: g.name, small: state.played[g.id] ? time(state.played[g.id].seconds) : '', tile: HB.tile(g), on: g.id === favourite()?.id, pick: () => ((state.settings.last = g.id), draw()) })), { label: 'Dodaj inną grę', tile: el('span.tile', icon('plus')), pick: () => HB.go('games') }]);
  }
  function base() {
    const list = HB.tweaks().filter((t) => t.advised);
    const on = list.filter((t) => t.on).length;
    const loading = !state.known || !state.tweaks;
    const g = state.session ? state.games.find((x) => x.id === state.session.id) ?? favourite() : favourite();
    const played = g && state.played[g.id];
    const done = busy ? on + (busy.i ?? 0) : on;
    const left = list.length - on;
    const go = state.session ? el('button.btn.running.big.go', { onclick: () => HB.go('games', { id: state.session.id }) }, icon('games'), 'W grze')
      : busy || (loading && !state.failed) ? el('button.btn.hot.big.go', { disabled: true }, el('i.spin'), busy ? 'Startuję' : 'Sprawdzam')
        : left > 0 ? el('button.btn.hot.big.go', { onclick: boost }, line('bolt'), 'BOOST')
          : g?.canStart ? el('button.btn.hot.big.go', { onclick: play }, line('play'), 'GRAJ')
            : g ? el('button.btn.hot.big.go', { onclick: () => HB.go('games', { id: g.id }) }, icon('games'), 'Pokaż grę')
            : el('button.btn.hot.big.go', { onclick: () => HB.go('games') }, icon('plus'), 'Dodaj grę');
    // Nobody has to BOOST first: while something still waits (or the computer is being looked at) the game can be started right beside it.
    const free = g?.canStart && !state.session && (busy || left > 0 || (loading && !state.failed)) && el('button.btn.big.free', { onclick: play, disabled: Boolean(busy), title: `Uruchom ${g.name} bez włączania ustawień` }, line('play'), 'GRAJ');
    return [
      g ? el('button.pickgame', { onclick: chooser, 'aria-label': `Gra: ${g.name}. Wybierz inną` }, HB.tile(g), el('span', el('b', el('span', g.name), icon('down')), el('small', played ? `Zagrane: ${time(played.seconds)}` : 'Jeszcze bez Boosta')))
        : el('button.pickgame', { onclick: () => HB.go('games') }, el('span.tile', icon('plus')), el('span', el('b', el('span', 'Dodaj grę')), el('small', loading ? 'Szukam gier…' : 'Nie znalazłem żadnej'))),
      el('i.sep'),
      el('div.done.soft', el('div.n', el('small', 'Włączone'), el('b', String(Math.min(done, list.length)), el('i', ` / ${list.length}`))), el('div.m', el('div', el('b', busy ? busy.title ?? '' : left && !loading ? 'Ustawienia dla Ciebie' : loading ? 'Sprawdzam…' : 'Komplet'), el('span', left && !loading ? `czeka ${left}` : '')), el('span.meter', { css: { '--w': `${list.length ? Math.round((done / list.length) * 100) : 0}%` } }, el('i'))), el('button.btn.sm', { onclick: () => HB.go('tweaks'), 'aria-label': 'Wybierz ustawienia' }, icon('tweaks'))),
      free,
      go,
    ];
  }
  function draw() {
    const list = side.querySelector('.finds ul')?.scrollTop ?? 0;
    clear(say, words());
    clear(side, glass());
    clear(dock, base());
    const ul = side.querySelector('.finds ul');
    if (ul) ul.scrollTop = list;
    HB.stage.show('start', Boolean(busy || state.session));
  }
  const offs = ['facts', 'tweaks', 'games', 'session', 'played', 'gfx'].map((n) => bus.on(n, draw));
  draw();
  return () => offs.forEach((f) => f());
};
