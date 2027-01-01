'use strict';

HB.pages.settings = (root) => {
  const { el, state, call, clear, bus, count } = HB;
  root.classList.add('narrow');
  const sw = (key, title, text) => el('div.row', el('div', el('b', title), el('p', text), HB.proof(state.proofs?.[key])), HB.toggle(state.settings[key], title, async (v) => {
    state.settings = await call('set', { key, value: v });
    bus.emit('settings');
    if (key === 'motion') HB.motion();
    return state.settings[key];
  }));
  const apps = el('p');
  const names = () => clear(apps, state.settings.closeApps.length ? `Teraz: ${state.settings.closeApps.map((x) => state.names?.[x] ?? x.replace(/\.exe$/, '')).join(', ')}. OneDrive i Dropbox włączymy po grze z powrotem, resztę otworzysz sam.` : 'Na razie nic nie zamykamy.');
  names();
  // „Dostęp”: until when, the code, the subscription, this computer's place on the code
  const door = el('section.panel.door');
  const NAMES = { trial: 'Darmowa próba', month: 'Dostęp na miesiąc', year: 'Dostęp na rok', sub: 'Subskrypcja', gift: 'Dostęp z kodu' };
  const SUBS = { active: (s) => `Odnowi się ${HB.day(s.periodEnd)} za ${s.text}.`, ending: (s) => `Anulowana. Działa do ${HB.day(s.periodEnd)}, nic więcej nie pobierzemy.`, past_due: () => 'Ostatnia płatność nie przeszła. Stripe spróbuje ponownie – sprawdź kartę.' };
  function access() {
    const a = state.access;
    const s = a.sub && SUBS[a.sub.state] ? a.sub : null;
    const buy = a.until !== 0 && s?.state !== 'active' && s?.state !== 'past_due';
    clear(door, el('div.phead', HB.icon('shield'), el('h2', 'Dostęp')),
      el('div.row', el('div', el('b', NAMES[a.kind] ?? 'Dostęp'), el('p', s ? SUBS[s.state](s) : a.until === 0 ? 'Na zawsze.' : `Działa do ${HB.day(a.until)}.`)),
        s && s.state !== 'past_due' && HB.button('.sm.quiet', s.state === 'ending' ? 'Wznów' : 'Anuluj subskrypcję', async () => {
          if (s.state === 'active' && !(await HB.ask('Anulować subskrypcję?', `Boost będzie działał do ${HB.day(s.periodEnd)}. Potem nic już nie pobierzemy.`, 'Anuluj subskrypcję', { no: 'Zostaw', danger: true }))) return;
          HB.took(await call('accessSubscription', { action: s.state === 'ending' ? 'resume' : 'cancel' }));
          HB.toast(state.access.sub.state === 'ending' ? 'Subskrypcja anulowana' : 'Subskrypcja wznowiona', '', 'good');
        }), buy && el('button.btn.sm.hot', { onclick: () => HB.go('enter', { more: true }) }, a.state === 'trial' ? 'Kup dostęp' : 'Przedłuż')),
      a.code && el('div.row', el('div', el('b', 'Twój kod'), el('p', 'Zapisz go. Wpiszesz go po zmianie systemu albo na drugim komputerze.')), HB.codeRow(a.code)),
      a.code && a.devices && el('div.row', el('div', el('b', `Komputery z tym kodem: ${a.devices} z ${a.maxDevices}`), el('p', 'Odłącz ten, jeśli chcesz zwolnić miejsce dla innego.')), HB.button('.sm.quiet', 'Odłącz ten komputer', async () => {
        if (!(await HB.ask('Odłączyć ten komputer?', 'Boost przestanie tu działać, dopóki nie wpiszesz kodu ponownie. Zapisz kod, zanim klikniesz.', 'Odłącz', { danger: true }))) return;
        HB.took(await call('accessLeave'));
      })));
  }
  if (state.access) access();
  root.append(HB.head('settings', 'Ustawienia'), door,
    el('section.panel', el('div.phead', HB.icon('games'), el('h2', 'Gdy uruchomisz grę')),
      sw('session', 'Pilnuj gier', 'Boost sam zauważy grę i włączy to, co niżej. Po grze zasilanie wraca do tego, co było.'),
      sw('power', 'Pełna moc procesora', state.facts?.laptop ? 'Na czas gry laptop przechodzi w tryb „Najlepsza wydajność”. Tylko na ładowarce.' : 'Własny plan zasilania tylko na czas gry. Twój zwykły plan zostaje nietknięty.'),
      sw('calm', 'Programy w tle na bok', 'Na czas gry przeglądarka, launchery i aktualizatory oddają jej procesor. Nic się nie zamyka, a po grze wszystko wraca. Discord, mysz i nagrywanie działają jak zwykle.'),
        state.facts?.nic?.kind === 'wifi' && sw('wifi', 'Spokojne Wi-Fi', 'Na czas gry karta Wi-Fi przestaje szukać innych sieci. To szukanie co minutę potrafi podnieść ping o kilkaset milisekund.'),
        sw('priority', 'Gra przed innymi programami', 'Wyższy priorytet niż programy w tle. Gry z mocnym anti-cheatem mogą na to nie pozwolić.'),
      el('div.row', el('div', el('b', 'Zamykaj programy'), apps), el('button.btn.sm', { onclick: () => HB.go('clean', { tab: 'programs' }) }, 'Wybierz'))),
    el('section.panel', el('div.phead', HB.icon('settings'), el('h2', 'Aplikacja')),
      sw('login', 'Startuj razem z Windowsem', 'Cicho, tylko ikona przy zegarze. Zajmuje niewiele pamięci.'),
      sw('tray', 'Zamykanie chowa do zegara', 'Boost dalej pilnuje gier. Całkiem zamkniesz go prawym przyciskiem na ikonie.'),
      sw('motion', 'Ruchome tło', 'Fale za panelami płyną i reagują na mysz. Podczas gry i tak wszystko stoi.'),
      sw('sounds', 'Dźwięki', 'Krótkie kliknięcia przełączników.')),
    el('section.panel', el('div.phead', HB.icon('shield'), el('h2', 'O aplikacji')),
      el('div.row', el('div', el('b', `Hammer Boost ${state.version ?? ''}`), el('p', 'Wersja testowa. Podzespoły, gry i wyniki zostają na Twoim komputerze. Strona dostaje tylko to, co potrzebne do sprawdzenia dostępu.')), HB.button('.sm.quiet', 'Folder z danymi', () => call('openDir'))),
      state.settings.hidden?.length > 0 && el('div.row', el('div', el('p', `${count(state.settings.hidden.length, 'ukryta gra', 'ukryte gry', 'ukrytych gier')}`)), HB.button('.sm.quiet', 'Pokaż ukryte', async (b) => {
        state.games = await call('unhide');
        state.settings.hidden = [];
        bus.emit('games');
        b.closest('.row').remove();
      })),
      el('div.row', el('div', el('p', 'Ikony: Font Awesome (CC BY 4.0). Litery: Montserrat (OFL). Pomiar klatek: PresentMon, Intel (MIT).')))));
  return bus.on('access', () => state.access?.ok && access());
};
