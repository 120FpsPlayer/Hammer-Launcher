'use strict';
/* The instance's own page (the page id `instance`, lit under „Instancje” in the menu): everything that belongs to one
   instance in one place – GRAJ and what the instance is, then tabs: Przegląd, Mody, Światy, Serwery, Zrzuty, Konsola
   and Ustawienia. The tabs with content are the launcher's own pages, drawn inside this one (HS.views.mods, worlds,
   servers, gallery, console – they all work on the selected instance, so the page selects its instance first); the
   pages keep their names – HS.go('mods'), 'worlds' and 'gallery' open this page on that tab (js/app.js IN_INSTANCE). Opened from an instance's card („Otwórz”, Enter, the „…” menu), from
   „Wybrana instancja” on Graj and from Szukaj: HS.instanceUi.open(id, tab). */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt, LOADERS } = HS;

  // [id, label, icon, the launcher's page drawn inside – null for the two tabs made here]
  const TABS = [
    ['overview', 'Przegląd', 'compass', null],
    ['mods', 'Mody', 'puzzle', 'mods'],
    ['worlds', 'Światy', 'globe', 'worlds'],
    ['servers', 'Serwery', 'server', 'servers'],
    ['shots', 'Zrzuty', 'image', 'gallery'],
    ['console', 'Konsola', 'terminal', 'console'],
    ['settings', 'Ustawienia', 'sliders', null],
  ];
  const loaderLine = (i) => `Minecraft ${i.mcVersion}${i.loader !== 'vanilla' ? ` · ${LOADERS[i.loader]?.name ?? i.loader}` : ''}`;

  /** The page a tab is known by to the rail, the scene and HS.go: Mody, Światy and Zrzuty are pages of their own name. */
  const addressOf = (tab) => ({ mods: 'mods', worlds: 'worlds', shots: 'gallery' })[tab] ?? 'instance';

  /** `address`: the tab the page was opened on by the name of a page (HS.go('mods') – js/app.js IN_INSTANCE). */
  function render(root, address = null) {
    let tab = address ?? (TABS.some((t) => t[0] === HS.remember('instance.tab')) ? HS.remember('instance.tab') : 'overview');
    if (address) HS.remember('instance.tab', address);
    let byName = Boolean(address) && !root.querySelector('.hub'); // (drawn again where it is – Hammer+ went on – it keeps the instance's own)
    // (the first drawing shows what that page would: every instance's screenshots, the shop of mods)
    let stopTab = null; // the cleanup of the page drawn inside
    let shownFor = null; // the instance the open tab was drawn for
    const head = h('div.hub-head');
    const tabsEl = h('div.hub-tabs', { role: 'tablist', 'aria-label': 'Części instancji' });
    const body = h('div.hub-body', { role: 'tabpanel' });
    const inst = () => state.instance;

    const pickInstance = (anchor) =>
      HS.menu(anchor, [
        ...state.instances.map((i) => ({ node: HS.tile(i, 26), label: i.name, raw: true, hint: state.running.has(i.id) ? 'w grze' : i.pending ? HS.pendingHint(i) : `${i.mcVersion}${i.loader !== 'vanilla' ? ` ${LOADERS[i.loader]?.name}` : ''}`, on: i.id === inst()?.id, onClick: () => state.selectInstance(i.id) })),
        '-',
        { icon: 'plus', label: 'Nowa instancja…', onClick: () => HS.editInstance() },
      ]);

    function drawHead() {
      const i = inst();
      if (!i) return clear(head);
      const run = state.running.get(i.id);
      const live = run === 'running' || run === 'starting';
      const making = i.pending ? (i.pending === 'copy' ? 'Kopiowanie…' : 'Instalowanie…') : null;
      const news = (state.updates?.instances ?? []).find((u) => u.id === i.id)?.count;
      const more = h('button.glass-btn.icon', { type: 'button', title: 'Więcej – wszystko, co można zrobić z tą instancją', 'aria-label': 'Więcej opcji instancji', onclick: (e) => HS.instanceActions.menu(i, e.currentTarget, { page: false }) }, icon('ellipsis'));
      clear(
        head,
        h(
          'div.hub-top',
          h('nav.crumbs', { 'aria-label': 'Gdzie jesteś' }, h('button.crumb.glass-btn.icon', { type: 'button', title: 'Wróć do Instancji', 'aria-label': 'Instancje', onclick: () => HS.go('instances') }, HS.line('left'))),
          h(
            'button.hub-switch',
            { type: 'button', title: 'Zmień instancję', 'aria-label': 'Zmień instancję', onclick: (e) => pickInstance(e.currentTarget) },
            h(`span.hub-tile${live ? '.live' : ''}`, HS.islePic(i)),
            h('span.hub-name', h('span.pick-name', HS.raw(h('h1.ellipsis', i.name)), HS.line('down')), h('small', loaderLine(i))),
          ),
          h('div.hub-actions', i.pending ? null : h('button.glass-btn.hub-lan', { type: 'button', title: 'Otwórz swój świat dla znajomych – bez serwera', 'aria-label': 'Graj ze znajomymi', onclick: () => HS.lanUi.open(i) }, HS.line('people'), h('span', 'Graj ze znajomymi')), more, HS.goButton(i, '.hub-play')),
        ),
        h(
          'div.hub-chips',
          run ? HS.chip(run === 'preparing' ? 'Pobieranie' : state.benchmarks.has(i.id) ? 'Trwa test FPS' : 'W grze', 'ok', 'play') : null,
          making ? h('span.chip.accent', h('span.spinner'), making) : null,
          HS.chip(LOADERS[i.loader]?.name ?? i.loader, i.loader === 'vanilla' ? null : 'accent', i.loader === 'vanilla' ? 'cube' : 'puzzle'),
          i.optimized && i.loader !== 'vanilla' ? HS.chip('Zoptymalizowana', 'ok', 'bolt') : null,
          HS.hammerClientOn(i) ? HS.chip('Hammer Client', 'accent', 'hammer') : null,
          i.modpack ? HS.chip(i.modpack.version ? `Paczka ${i.modpack.version}` : 'Paczka modów', null, 'box') : null,
          news ? h('button.chip.accent.update-badge', { type: 'button', title: 'Zobacz, co można zaktualizować', onclick: () => (HS.remember('instance.mods', 'installed'), go('mods')) }, icon('arrow-up'), fmt.count(news, 'aktualizacja', 'aktualizacje', 'aktualizacji')) : null,
          HS.chip(i.playTimeMs ? fmt.duration(i.playTimeMs) : 'jeszcze nie grano', null, 'clock'),
        ),
      );
    }

    function drawTabs() {
      const i = inst();
      const running = i && state.running.has(i.id);
      const crashed = i && state.crashes.has(i.id);
      clear(
        tabsEl,
        TABS.map(([id, label, ic]) =>
          h(
            `button.hub-tab${tab === id ? '.on' : ''}`,
            { type: 'button', role: 'tab', 'aria-selected': String(tab === id), tabindex: tab === id ? '0' : '-1', dataset: { tab: id }, onclick: () => go(id) },
            icon(ic),
            h('span', label),
            id === 'console' && (running || crashed) ? h(`i.hub-tab-dot${crashed && !running ? '.err' : ''}`, { title: running ? 'Gra działa' : 'Gra się wysypała – zobacz dlaczego' }) : null,
          ),
        ),
      );
    }
    // ← → walk the tabs (the usual keyboard of a row of tabs)
    tabsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = TABS.findIndex((t) => t[0] === tab);
      e.preventDefault();
      go(TABS[(n + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length][0]);
      tabsEl.querySelector('.hub-tab.on')?.focus();
    });

    /* ── Przegląd ── */
    function overview(host) {
      const i = inst();
      const stat = (ic, label, value) => h('div.hub-stat', h('span.hub-stat-ico', icon(ic)), h('div', h('small', label), h('b', value)));
      const link = (ic, title, text, onClick) => h('button.hub-link', { type: 'button', onclick: onClick }, h('span.hub-link-ico', icon(ic)), h('span.hub-link-txt', h('b', title), h('small', text)), icon('chevron-right'));
      const crash = state.crashes.get(i.id);
      const news = (state.updates?.instances ?? []).find((u) => u.id === i.id)?.count;
      // the worlds played last and the newest screenshots – each leads to its tab
      const worldsBox = h('section.card', h('div.card-head', icon('globe'), h('h2.grow', 'Ostatnie światy'), h('button.btn.sm', { type: 'button', onclick: () => go('worlds') }, 'Wszystkie', icon('chevron-right'))), h('div.hub-list', h('div.skeleton', { style: { height: '52px' } })));
      const shotsBox = h('section.card', h('div.card-head', icon('image'), h('h2.grow', 'Ostatnie zrzuty'), h('button.btn.sm', { type: 'button', onclick: () => go('shots') }, 'Wszystkie', icon('chevron-right'))), h('div.hub-shots', h('div.skeleton', { style: { height: '78px' } })));
      const none = (text) => h('p.muted.hub-none', text);
      api.worlds.list(i.id).then((list) => {
        const box = worldsBox.querySelector('.hub-list');
        const last = [...(list ?? [])].sort((a, b) => new Date(b.lastPlayed ?? 0) - new Date(a.lastPlayed ?? 0)).slice(0, 3);
        clear(box, last.length ? last.map((w) => h('div.hub-row', h('span.hub-pic', w.icon ? h('img', { src: w.icon, alt: '' }) : icon('globe')), h('div.grow', HS.raw(h('b.ellipsis', w.name)), h('small', fmt.ago(w.lastPlayed))), h('button.btn.sm.icon.primary', { type: 'button', title: 'Uruchom grę od razu w tym świecie', 'aria-label': 'Graj', disabled: Boolean(w.broken || state.running.has(i.id)), onclick: () => HS.play(i.id, { world: w.folder, worldName: w.name }) }, icon('play')))) : none('Nie ma tu jeszcze światów.'));
      }).catch(() => clear(worldsBox.querySelector('.hub-list'), none('Nie ma tu jeszcze światów.')));
      api.gallery.list(i.id).then((list) => {
        const box = shotsBox.querySelector('.hub-shots');
        clear(box, list?.length ? list.slice(0, 6).map((x) => h('button.sum-shot', { type: 'button', title: 'Otwórz w Galerii', onclick: () => go('shots') }, h('img', { src: x.url, alt: '', loading: 'lazy', decoding: 'async' }))) : none('Zrzuty z gry (klawisz F2) pojawią się tutaj.'));
      }).catch(() => clear(shotsBox.querySelector('.hub-shots'), none('Zrzuty z gry (klawisz F2) pojawią się tutaj.')));
      clear(
        host,
        h(
          'div.hub-overview',
          crash ? h('div.hub-note.err', icon('warning'), h('div.grow', h('b', 'Ostatnia gra się wysypała'), HS.raw(h('small.ellipsis', crash.title ?? ''))), h('button.btn.sm', { type: 'button', onclick: () => go('console') }, 'Zobacz dlaczego', icon('chevron-right'))) : null,
          news ? h('div.hub-note', icon('arrow-up'), h('div.grow', h('b', 'Są nowsze wersje modów'), h('small', 'Zaktualizujesz je jednym kliknięciem w zakładce Mody.')), h('button.btn.sm', { type: 'button', onclick: () => (HS.remember('instance.mods', 'installed'), go('mods')) }, 'Zobacz listę', icon('chevron-right'))) : null,
          h(
            'div.hub-stats',
            stat('clock', 'Czas gry', i.playTimeMs ? fmt.duration(i.playTimeMs) : 'jeszcze nie grano'),
            stat('signal', 'Ostatnio', fmt.ago(i.lastPlayed)),
            stat('bolt', 'Optymalizacja', i.optimized && i.loader !== 'vanilla' ? 'włączona' : 'wyłączona'),
            stat('memory', 'Pamięć RAM', i.memoryMb ? fmt.mb(i.memoryMb) : state.settings.memoryMb ? fmt.mb(state.settings.memoryMb) : 'automatycznie'),
          ),
          h('div.hub-two', worldsBox, shotsBox),
          h(
            'section.card',
            h('div.card-head', icon('bolt'), h('h2.grow', 'Szybkie akcje')),
            h(
              'div.hub-links',
              link('gauge', 'Optymalizacja', 'Więcej FPS: grafika, mody, RAM i Java.', () => HS.go('optimize')),
              link('heartbeat', 'Test FPS', 'Sprawdź, ile klatek masz naprawdę.', () => HS.openBenchmark(i.id)),
              link('gamepad', 'Szybkie ustawienia gry', 'FOV, czułość i klawisze – bez włączania gry.', () => HS.gameOptionsUi.open(i)),
              link('share', 'Udostępnij', 'Wyślij tę instancję znajomemu.', () => HS.shareUi.exportDialog(i)),
              link('folder', 'Otwórz folder', 'Pliki tej instancji na dysku.', () => attempt(() => api.app.openFolder(i.id))),
              link('pen', 'Edytuj', 'Nazwa, ikona, wersja i loader.', () => HS.editInstance(i)),
            ),
          ),
        ),
      );
      return null;
    }

    /* ── Ustawienia: what can be changed about this very instance, one plain line of help each ── */
    function settingsTab(host) {
      const i = inst();
      const all = HS.instanceActions.list(i);
      const row = (a, button) => h('div.set-row', h('div.txt', h('b', a.label), a.text ? h('small', a.text) : null), h('div.ctl', h(`button.btn${a.danger ? '.danger' : ''}`, { type: 'button', disabled: Boolean(a.disabled), title: a.title ?? null, onclick: a.onClick }, icon(a.icon), button)));
      const pick = (ids, names) => ids.map((id) => all.find((a) => a.id === id)).filter(Boolean).map((a) => row(a, names[a.id] ?? a.label));
      clear(
        host,
        h(
          'div.settings.hub-settings',
          h('section.card', h('div.card-head', icon('sliders'), h('h2', 'Ta instancja')), pick(['edit', 'quick', 'official'], { edit: 'Edytuj instancję', quick: 'Otwórz', official: 'Przenieś' }), h('div.set-row', h('div.txt', h('b', 'Optymalizacja'), h('small', 'Grafika, mody wydajnościowe, RAM i flagi Javy tej instancji – na stronie Optymalizacja.')), h('div.ctl', h('button.btn', { type: 'button', onclick: () => HS.go('optimize') }, icon('gauge'), 'Optymalizacja')))),
          h('section.card', h('div.card-head', icon('share'), h('h2', 'Pliki i udostępnianie')), pick(['folder', 'share', 'lan', 'shortcut', 'duplicate'], { folder: 'Otwórz folder', share: 'Udostępnij', lan: 'Graj ze znajomymi', shortcut: 'Utwórz skrót', duplicate: 'Duplikuj' })),
          h('section.card', h('div.card-head', icon('wrench'), h('h2', 'Naprawa i usuwanie')), pick(['repair', 'remove'], { repair: 'Napraw', remove: 'Usuń instancję' })),
        ),
      );
      return null;
    }

    function mount() {
      stopTab?.();
      stopTab = null;
      const i = inst();
      shownFor = i?.id ?? null;
      if (!i) return clear(body);
      const page = TABS.find((t) => t[0] === tab)[3];
      const host = h(`div.hub-pane${page ? '.embed' : ''}`, { dataset: { tab } });
      clear(body, host);
      if (tab === 'overview') stopTab = overview(host);
      else if (tab === 'settings') stopTab = settingsTab(host);
      else {
        // (inside an instance the list of what is installed comes first – „Przeglądaj” is one click away)
        if (!byName && tab === 'mods') HS.modsUi.open(HS.remember('instance.mods') ?? 'installed');
        if (!byName && tab === 'shots') HS.galleryUi.only(i.id);
        stopTab = HS.views[page].render(host) ?? null;
      }
      byName = false;
    }
    function go(id) {
      if (!TABS.some((t) => t[0] === id)) return;
      tab = HS.remember('instance.tab', id);
      drawTabs();
      mount();
      HS.nav.at(addressOf(id));
    }

    function draw() {
      const i = inst();
      if (!i) {
        stopTab?.();
        stopTab = null;
        return clear(root, h('div.page', HS.pageHead({ icon: 'cubes', title: 'Instancja', crumbs: [{ label: 'Instancje', go: () => HS.go('instances') }, { label: 'Instancja' }] }), h('div.card', HS.empty('cube', 'Brak instancji', 'Utwórz pierwszą instancję, aby zagrać.', h('button.btn.primary', { type: 'button', onclick: () => HS.editInstance() }, icon('plus'), 'Nowa instancja')))));
      }
      if (!head.isConnected) clear(root, h('div.page.hub', head, tabsEl, body));
      drawHead();
      drawTabs();
      if (shownFor !== i.id) mount();
    }

    HS.instanceActions.ready().then(() => tab === 'settings' && body.isConnected && mount());
    draw();
    live = { go };
    if (!address) queueMicrotask(() => live && HS.nav.at(addressOf(tab))); // (opened on the tab it showed last)
    if (wantedTab) {
      const to = wantedTab;
      wantedTab = null;
      if (to !== tab) go(to);
    }
    // the selected instance changed, was renamed or removed · a game started or ended · mod updates were found
    const redraw = () => draw();
    const sameTab = () => (drawHead(), drawTabs(), (tab === 'overview' || tab === 'settings') && mount());
    const offs = [bus.on('settings', redraw), bus.on('instances', sameTab), bus.on('game', sameTab), bus.on('updates', sameTab)];
    return () => {
      live = null;
      stopTab?.();
      offs.forEach((f) => f());
    };
  }

  let live = null; // the page while it is open: { go(tab) }
  let wantedTab = null; // asked for before the page was drawn

  /** Opens the page of one instance (it becomes the selected one), on a tab when one is named. */
  async function open(id, tab = null) {
    if (id && state.instance?.id !== id) await state.selectInstance(id).catch(() => {});
    if (live) return tab ? live.go(tab) : null;
    wantedTab = tab;
    HS.go('instance');
  }

  HS.instanceUi = { open, render, isOpen: () => Boolean(live), TABS: TABS.map(([id, label]) => ({ id, label })) };
  HS.views.instance = { title: 'Instancja', icon: 'cubes', render };
})();
