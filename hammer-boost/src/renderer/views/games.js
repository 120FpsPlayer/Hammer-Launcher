'use strict';

/* Gry: what is on this computer, and a page for each – start, ping to its servers, graphics, what to set in the game. */
HB.pages.games = (root, input) => {
  const { el, state, call, clear, count, bus, time, num, pingClass } = HB;
  const SHOPS = { steam: 'Steam', epic: 'Epic Games', riot: 'Riot', battlenet: 'Battle.net', ubisoft: 'Ubisoft', ea: 'EA', gog: 'GOG', xbox: 'Xbox', roblox: 'Roblox', hammer: 'Hammer Launcher', own: 'Dodana przez Ciebie', inne: 'Na tym komputerze' };
  let open = input?.id ?? null;
  const best = (HB.best ??= new Map());

  function cover(g, big = false) {
    const box = el('span.plate', { css: { '--c': g.color } }, !g.art && HB.tile(g));
    const p = state.played[g.id];
    return [g.art ? el('img.art', { src: g.art, alt: '', loading: 'lazy' }) : box, best.has(g.id) && el(`span.best.${pingClass(best.get(g.id))}`, `${Math.round(best.get(g.id))} ms`),
      el('span.foot', el('b', g.name), el('small', big || !p ? SHOPS[g.from] ?? '' : time(p.seconds)))];
  }
  async function add() {
    try {
      const r = await call('addGame');
      if (!r) return;
      const fresh = r.find((g) => !state.games.some((x) => x.id === g.id));
      state.games = r;
      bus.emit('games');
      HB.reload();
      if (fresh) HB.toast(`Dodano: ${fresh.name}`, 'Boost włączy się sam, gdy ją uruchomisz.', 'good');
    } catch (err) {
      HB.oops(err);
    }
  }
  function shelf() {
    clear(root, HB.head('games', 'Twoje gry', state.games.length ? 'Uruchom grę stąd albo jak zawsze. Boost i tak ją zauważy.' : 'Szukam w Steamie, Epicu, Riocie, Battle.net, Ubisofcie, Xboxie i Robloksie.', HB.button('', [HB.icon('refresh'), 'Szukaj ponownie'], async () => {
      state.games = await call('games');
      bus.emit('games');
    })),
    el('div.shelf', state.games.map((g) => el('button.game', { onclick: () => ((open = g.id), draw()), 'aria-label': g.name }, cover(g))), el('button.game.add', { onclick: add }, el('i', HB.icon('plus')), el('b', 'Dodaj grę'), el('small', 'Wskaż jej plik .exe'))));
  }

  function one(g) {
    const list = el('ul.servers');
    const rows = new Map();
    function servers() {
      rows.clear();
      clear(list, g.servers.map((s) => {
        const ms = el('b', '…');
        const bar = el('div.meter', el('i'));
        rows.set(s.id, { ms, bar });
        return el('li', el('div', s.name, s.near && el('small', 'centrum danych')), bar, ms, s.own ? el('button.x', { 'aria-label': `Usuń ${s.name}`, onclick: async () => swap(await call('removeServer', { game: g.id, id: s.id })) }, '×') : el('button.btn.sm.quiet', { onclick: () => HB.go('ping', { game: g.id, server: s.id }) }, 'Śledź'));
      }), !g.servers.length && el('li.empty', 'Ta gra nie ma serwerów do sprawdzenia. Możesz dodać własny adres.'));
    }
    const swap = (games) => {
      state.games = games;
      g = games.find((x) => x.id === g.id);
      servers();
      if (g.servers.length) measure();
    };
    const measure = () => call('pings', { game: g.id }).then((r) => {
      const ok = r.filter((x) => x.ms !== null);
      if (ok.length) best.set(g.id, Math.min(...ok.map((x) => x.ms)));
    }).catch(HB.oops);
    const off = bus.on('ping-one', (r) => {
      const row = r.game === g.id && rows.get(r.id);
      if (!row) return;
      row.ms.textContent = r.ms === null ? 'brak' : `${num(r.ms)} ms`;
      row.ms.className = pingClass(r.ms);
      row.bar.style.setProperty('--w', r.ms === null ? '0%' : `${Math.max(4, 100 - Math.min(96, r.ms / 1.6))}%`);
    });
    const address = el('input.field', { placeholder: 'np. 185.12.44.10:27015', 'aria-label': 'Adres serwera', maxlength: '120' });
    const form = el('form.row', el('div', address), el('button.btn', { type: 'submit' }, 'Dodaj adres'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await call('addServer', { game: g.id, address: address.value });
        address.value = '';
        swap(r);
      } catch (err) {
        HB.oops(err);
      }
    });
    const p = state.played[g.id];
    const own = g.from === 'own';
    clear(root, el('header.head', el('button.btn', { 'aria-label': 'Wszystkie gry', onclick: () => ((open = null), draw()) }, HB.icon('back')), el('div', el('h1', g.name), el('p', SHOPS[g.from] ?? ''))),
      el('div.one',
        el('div.cover', el('div.game', cover(g, true)),
          g.canStart && HB.button('.hot.big', 'Graj', async () => {
            await call('play', { id: g.id });
            state.settings.last = g.id;
            HB.toast(`Uruchamiam: ${g.name}`, 'Boost włączy się sam, kiedy gra się pokaże.');
          }),
          el('button.btn.quiet', { onclick: () => HB.go('fps', { game: g.id }) }, 'Zmierz FPS w tej grze'),
          p && el('p.tag', `Zagrane z Boostem: ${time(p.seconds)}`),
          HB.button('.quiet.sm', own ? 'Usuń z listy' : 'Ukryj tę grę', async () => {
            if (!(await HB.ask(own ? `Usunąć „${g.name}” z listy?` : `Ukryć „${g.name}”?`, 'Sama gra zostanie na dysku. Boost przestanie jej pilnować.', own ? 'Usuń' : 'Ukryj', { danger: true }))) return;
            state.games = await call('removeGame', { id: g.id });
            open = null;
            draw();
          })),
        el('div.cols',
          g.config && graphics(g),
          (g.servers.length > 0 || g.net !== 'none') && el('section.panel.full', el('div.phead', HB.icon('ping'), el('div', el('h2', 'Ping do serwerów'), g.servers.some((s) => s.near) && el('p', 'Gra nie podaje adresów swoich serwerów, więc mierzymy do centrów danych w tych miastach. W grze zobaczysz podobne liczby.')), el('div.right', g.servers.length > 0 && HB.button('.sm.quiet', 'Zmierz ponownie', measure))), list, form),
          g.launch && el('section.panel', el('div.phead', HB.icon('settings'), el('h2', 'Opcje uruchamiania')), el('p', 'W Steamie: prawy przycisk na grze → Właściwości → Opcje uruchamiania.'), el('div.row', el('div', el('code', g.launch)), HB.button('.sm', 'Kopiuj', async () => {
            await navigator.clipboard.writeText(g.launch);
            HB.toast('Skopiowane', '', 'good');
          }))),
          g.id === 'minecraft' && el('section.panel', el('div.phead', HB.icon('rocket'), el('h2', 'Hammer Launcher')), el('p', g.hammer ? 'Jest na tym komputerze. Mody na FPS ustawisz w nim jednym kliknięciem.' : 'Darmowy launcher z modami na FPS dobranymi do Twojego komputera.'), !g.hammer && el('div.row', el('div'), HB.button('.sm', 'Pobierz', () => call('open', 'https://hammerclient.com')))),
          g.tips.length > 0 && el(`section.panel${g.launch || g.id === 'minecraft' ? '' : '.full'}`, el('div.phead', HB.icon('rocket'), el('h2', 'Co ustawić w samej grze')), el('ul.tips', g.tips.map((t) => el('li', el('span', t))))))));
    servers();
    if (g.servers.length) measure();
    return off;
  }
  /** Graphics in one click, and how sharp the 3D picture is – the two things that give the most FPS of all. */
  function graphics(g) {
    const body = el('div.gfx');
    const box = el('section.panel.full', el('div.phead', HB.icon('gpu'), el('h2', 'Grafika jednym kliknięciem')), body);
    const act = async (name, input, good) => {
      const r = await call(name, { game: g.id, ...input });
      (state.gfx ??= {})[g.id] = r;
      put(r);
      if (good) HB.toast(good[0], good[1]?.(r) ?? '', 'good');
    };
    const put = (s) => s && clear(body,
      !s.there ? el('p', `Uruchom ${g.name} choć raz, żeby gra zapisała swoje ustawienia.`) : [
        s.gives && el('p.gives', s.gives),
        s.presets.map((p) => el(`div.row${s.active === p.id ? '.on' : ''}`, el('div', el('b', p.name), el('p', p.what)), s.active === p.id ? el('span.tag.good', 'Ustawione')
          : HB.button('.sm', 'Ustaw', () => act('configApply', { preset: p.id, scale: s.scale?.set ?? null }, [`Ustawione: ${p.name}`, (r) => (r.changed ? `Zmieniono ${count(r.changed, 'wartość', 'wartości', 'wartości')} w ustawieniach gry.` : 'Już tak było.')])))),
        s.scale && el('div.row.scale', el('div', el('b', s.scale.name), el('p', 'Im mniej, tym więcej FPS na słabej karcie. Obraz jest mniej ostry, menu zostaje ostre.')),
          el('div.tabs', s.scale.list.map((n) => el(`button${s.scale.now === n ? '.on' : ''}`, { onclick: () => act('configApply', { preset: s.active, scale: n }, [`${s.scale.name}: ${n}%`]).catch(HB.oops) }, `${n}%`)))),
        s.note && el('p.fine', s.note)],
      s.copy && el('div.row', el('div', el('p', 'Twoje ustawienia sprzed zmiany są zapisane.')), HB.button('.sm.quiet', 'Przywróć moje', () => act('configRestore', {}, ['Wróciły Twoje ustawienia']))));
    call('configState', { game: g.id }).then(put, HB.oops);
    return box;
  }

  let off = null;
  function draw() {
    off?.();
    off = null;
    const g = open && state.games.find((x) => x.id === open);
    if (g) off = one(g);
    else {
      open = null;
      shelf();
    }
    document.getElementById('view').scrollTop = 0;
  }
  const offs = [bus.on('games', () => !open && shelf()), bus.on('played', () => !open && shelf())];
  draw();
  return () => {
    offs.forEach((f) => f());
    off?.();
  };
};
