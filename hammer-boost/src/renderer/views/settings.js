'use strict';

HB.pages.settings = (root) => {
  const { el, state, call, clear, bus, count } = HB;
  root.classList.add('narrow');
  const sw = (key, title, text) => el('div.row', el('div', el('b', title), el('p', text)), HB.toggle(state.settings[key], title, async (v) => {
    state.settings = await call('set', { key, value: v });
    bus.emit('settings');
    if (key === 'motion') HB.motion();
    return state.settings[key];
  }));
  const apps = el('p');
  const names = () => clear(apps, state.settings.closeApps.length ? `Teraz: ${state.settings.closeApps.map((x) => state.names?.[x] ?? x.replace(/\.exe$/, '')).join(', ')}.` : 'Na razie nic nie zamykamy.');
  names();
  root.append(el('header.head', el('div', el('h1', 'Ustawienia'))),
    el('section.panel', el('div.phead', HB.icon('games'), el('h2', 'Gdy uruchomisz grę')),
      sw('session', 'Pilnuj gier', 'Boost sam zauważy grę i włączy to, co niżej. Po grze wszystko wraca.'),
      sw('power', 'Pełna moc procesora', 'Własny plan zasilania tylko na czas gry. Twój zwykły plan zostaje nietknięty.'),
      sw('priority', 'Gra przed innymi programami', 'Wysoki priorytet dla gry. Gry z mocnym anti-cheatem mogą na to nie pozwolić.'),
      el('div.row', el('div', el('b', 'Zamykaj programy'), apps), el('button.btn.sm', { onclick: () => HB.go('clean', { tab: 'programs' }) }, 'Wybierz'))),
    el('section.panel', el('div.phead', HB.icon('settings'), el('h2', 'Aplikacja')),
      sw('login', 'Startuj razem z Windowsem', 'Cicho, tylko ikona przy zegarze. Zajmuje niewiele pamięci.'),
      sw('tray', 'Zamykanie chowa do zegara', 'Boost dalej pilnuje gier. Całkiem zamkniesz go prawym przyciskiem na ikonie.'),
      sw('motion', 'Ruch 3D', 'Obraz za panelami rusza się za myszą, a turbina się kręci. Podczas gry i tak wszystko stoi.'),
      sw('sounds', 'Dźwięki', 'Krótkie kliknięcia przełączników.')),
    el('section.panel', el('div.phead', HB.icon('shield'), el('h2', 'O aplikacji')),
      el('div.row', el('div', el('b', `Hammer Boost ${state.version ?? ''}`), el('p', 'Wersja testowa. Wyniki zostają na Twoim komputerze i nigdzie ich nie wysyłamy.')), HB.button('.sm.quiet', 'Folder z danymi', () => call('openDir'))),
      state.settings.hidden?.length > 0 && el('div.row', el('div', el('p', `${count(state.settings.hidden.length, 'ukryta gra', 'ukryte gry', 'ukrytych gier')}`)), HB.button('.sm.quiet', 'Pokaż ukryte', async (b) => {
        state.games = await call('unhide');
        state.settings.hidden = [];
        bus.emit('games');
        b.closest('.row').remove();
      })),
      el('div.row', el('div', el('p', 'Ikony: Font Awesome (CC BY 4.0). Litery: Saira i Onest (OFL). Pomiar klatek: PresentMon, Intel (MIT).')))));
};
