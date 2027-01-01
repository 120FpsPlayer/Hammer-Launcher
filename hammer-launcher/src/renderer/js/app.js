'use strict';
/* Hammer Launcher – app shell: window buttons, sidebar, router, game events, PLAY / login. */

(() => {
  const { api, h, clear, icon, bus, state, toast, attempt } = HS;

  /*
   * The rail on the left: eight places, an icon and a word each – what one plays with on top, more FPS and the settings
   * at the bottom. A place can have more than one page: they are its tabs over the page (#subtabs) – Serwery / Mój
   * serwer, Znajomi / Czat, Ustawienia / Konsola, the Sklep's own – and an instance has a page of its own
   * (views/instance.js) whose tabs are Mody, Światy, Galeria… The ids of the pages are the same as ever: settings, links,
   * the tutorial, Szukaj and tests use them, and HS.go(id) opens every one of them.
   */
  const RAIL = [
    { id: 'home', label: 'Graj', icon: 'play' },
    { id: 'instances', label: 'Instancje', icon: 'cube' },
    { id: 'servers', label: 'Serwery', icon: 'server' },
    { id: 'friends', label: 'Znajomi', icon: 'people' },
    { id: 'skin', label: 'Szafa', icon: 'shirt' },
    { id: 'shop', label: 'Sklep', icon: 'bag' },
    { id: 'optimize', label: 'Więcej FPS', icon: 'bolt', low: true },
    { id: 'settings', label: 'Ustawienia', icon: 'cog', low: true },
  ];
  // A page that lives in another place lights up that place in the rail.
  const PARENT = { instance: 'instances', mods: 'instances', worlds: 'instances', gallery: 'instances', host: 'servers', chat: 'friends', plus: 'shop', season: 'shop', reforge: 'shop', console: 'settings' };
  // Pages that are tabs of the instance's own page: HS.go('mods') opens that page on this tab.
  const IN_INSTANCE = { mods: 'mods', worlds: 'worlds', gallery: 'shots' };
  // Ctrl+1…9 and Ctrl+0: the eight places in their order, then the two pages opened most often besides them.
  const KEYS = [...RAIL.map((r) => r.id), 'chat', 'console'];
  /*
   * The tabs of a place: { id, page, label, icon, order, badge(), live(), on(), go() } – `page` is the page the tab opens
   * and is lit for; `on` / `go` replace that for a tab inside a page. HS.nav.addTab(place, tab) adds one (or replaces the
   * one with the same id); a place with a single tab shows none.
   */
  const TABS = {
    servers: [
      { id: 'servers', page: 'servers', label: 'Serwery', icon: 'server', order: 1 },
      { id: 'host', page: 'host', label: 'Mój serwer', icon: 'tower', order: 2, live: () => HS.hostUi.active() && 'Twój serwer działa' },
    ],
    friends: [
      { id: 'friends', page: 'friends', label: 'Znajomi', icon: 'users', order: 1, badge: () => state.friendsIncoming || 0, badgeTitle: 'Zaproszenia do znajomych' },
      { id: 'chat', page: 'chat', label: 'Czat', icon: 'chat', order: 2, badge: () => HS.chatUi.unread(), badgeTitle: 'Nieprzeczytane wiadomości' },
    ],
    shop: [
      { id: 'season', page: 'season', label: 'Sezon', icon: 'fire', order: 1, badge: () => HS.seasonUi.waiting(), badgeTitle: 'Nagrody do odebrania' },
      { id: 'shop', page: 'shop', label: 'Witryna', icon: 'store', order: 2, on: () => current === 'shop' || current === 'catalog' },
      { id: 'money', page: 'money', label: 'Hammer+ i młotki', icon: 'crown', order: 3, on: () => current === 'money' || current === 'plus' },
      { id: 'reforge', page: 'reforge', label: 'Przekuwanie', icon: 'hammer', order: 4 },
    ],
    settings: [
      { id: 'settings', page: 'settings', label: 'Ustawienia', icon: 'sliders', order: 1 },
      { id: 'console', page: 'console', label: 'Konsola', icon: 'terminal', order: 2, badge: () => state.running.size, badgeTitle: 'Gra działa' },
    ],
  };
  const placeOf = (id) => HS.views[id]?.parent ?? PARENT[id] ?? id;
  let current = null;
  let cleanup = null;
  const trail = []; // the pages before this one – „Wróć” (Alt+←) walks back through them

  /* ── window buttons (frameless window) ── */
  const WIN_ICONS = { minimize: 'minus', maximize: 'square', close: 'close' };
  for (const btn of document.querySelectorAll('[data-win]')) {
    btn.append(icon(WIN_ICONS[btn.dataset.win]));
    btn.addEventListener('click', () => api.window[btn.dataset.win]());
  }
  api.on('window:state', ({ maximized }) => {
    const btn = document.querySelector('[data-win="maximize"]');
    clear(btn, icon(maximized ? 'restore' : 'square'));
    btn.title = maximized ? 'Przywróć' : 'Maksymalizuj';
  });

  /* (Hammer+ has no button in the title bar from 2.0.1 – it is bought in Sklep → „Hammer+ i młotki”, and the Hammer+
     page opens from there, from the account's „+” and from every locked feature.) */

  /* ── Młotki in the title bar: the wallet of the selected account, a click opens the Sklep (views/shop.js draws it) ── */
  const wallet = document.getElementById('tb-hammers');
  wallet.addEventListener('click', () => go('shop'));
  /** Asks the website for the wallet quietly: at the start, on another account, when Hammer+ goes on or off. */
  const loadWallet = (force = false) => {
    HS.shopUi.drawPill();
    HS.shopUi.load({ force }).catch(() => {});
  };

  /* ── Muzyka w launcherze: the speaker in the title bar mutes the music and the button sounds (js/sound.js) ── */
  const speaker = document.getElementById('tb-sound');
  speaker.addEventListener('click', () => attempt(() => HS.sound.toggleMute()));
  function drawSpeaker() {
    const off = HS.sound.muted();
    speaker.classList.toggle('off', off);
    speaker.title = off ? 'Włącz dźwięk launchera' : 'Wycisz muzykę i dźwięki launchera';
    speaker.setAttribute('aria-label', speaker.title);
    speaker.setAttribute('aria-pressed', String(off));
    clear(speaker, icon(off ? 'volume-off' : state.settings?.musicOn === false ? 'volume-low' : 'volume'));
  }

  /* ── Szukaj: the field in the title bar opens the palette (views/palette.js) – the same as Ctrl+K ── */
  const searchBtn = document.getElementById('tb-search');
  searchBtn.prepend(icon('search'));
  searchBtn.addEventListener('click', () => HS.paletteUi.open());

  /* ── the rail ── */
  const nav = document.getElementById('nav');
  const subtabs = document.getElementById('subtabs');
  const count = (n) => (n > 99 ? '99+' : String(n));
  function drawNav() {
    const live = [...state.running.values()].some((v) => v === 'running' || v === 'starting');
    const here = placeOf(current);
    const friends = (state.friendsIncoming || 0) + HS.chatUi.unread();
    const mark = {
      home: () => (live ? h('span.nav-live', { title: 'Gra działa', 'aria-label': 'Gra działa' }) : null),
      servers: () => (HS.hostUi.active() ? h('span.nav-live', { title: 'Twój serwer działa', 'aria-label': 'Twój serwer działa' }) : null),
      friends: () => (friends ? h('span.nav-badge', { title: HS.chatUi.unread() ? 'Nieprzeczytane wiadomości' : 'Zaproszenia do znajomych' }, count(friends)) : null),
      shop: () => (HS.seasonUi.waiting() ? h('span.nav-badge', { title: 'Nagrody sezonu do odebrania' }, count(HS.seasonUi.waiting())) : HS.shopUi.current()?.plus && HS.shopUi.current().daily.available ? h('span.nav-badge.gift', { title: 'Twoje codzienne młotki czekają' }, icon('gift')) : null),
    };
    const item = (r) =>
      h(
        `button.nav-item${here === r.id ? '.active' : ''}`,
        { type: 'button', onclick: () => go(HS.views[r.id]?.front?.() ?? r.id), 'aria-current': here === r.id ? 'page' : null, dataset: { page: r.id } },
        HS.line(r.icon),
        h('span.nav-text', r.label),
        mark[r.id]?.() ?? null,
      );
    // (drawn anew also by itself – a badge, a reward of the season: whoever walks it with the keyboard stays where they are)
    const held = nav.contains(document.activeElement) ? document.activeElement.dataset.page : null;
    clear(nav, RAIL.filter((r) => !r.low).map(item), h('div.nav-gap', { 'aria-hidden': 'true' }), RAIL.filter((r) => r.low).map(item));
    if (held) nav.querySelector(`.nav-item[data-page="${held}"]`)?.focus();
    drawTabs();
  }
  /** The tabs of the place that is open – nothing for a place with one page. */
  function drawTabs() {
    const list = (TABS[placeOf(current)] ?? []).filter((t) => !t.page || HS.views[t.page]).sort((a, b) => (a.order ?? 9) - (b.order ?? 9));
    // (the instance's own page has tabs of its own)
    subtabs.hidden = list.length < 2 || !list.some((t) => (t.on ? t.on() : t.page === current));
    if (subtabs.hidden) return clear(subtabs);
    const held = subtabs.contains(document.activeElement) ? document.activeElement.dataset.tab : null;
    clear(
      subtabs,
      list.map((t) => {
        const on = Boolean(t.on ? t.on() : t.page === current);
        const n = t.badge?.() || 0;
        const live = t.live?.() || null;
        return h(
          `button.subtab${on ? '.on' : ''}`,
          { type: 'button', role: 'tab', 'aria-selected': String(on), dataset: { tab: t.id, page: t.page ?? null }, onclick: () => (t.go ? t.go() : go(t.page)) },
          t.icon ? icon(t.icon) : null,
          h('span', t.label),
          n ? h('span.nav-badge', { title: t.badgeTitle ?? null }, typeof n === 'number' ? count(n) : n) : null,
          live ? h('span.nav-live', { title: live, 'aria-label': live }) : null,
        );
      }),
    );
    if (held) subtabs.querySelector(`.subtab[data-tab="${CSS.escape(held)}"]`)?.focus();
    return undefined;
  }
  // ← → walk the tabs (the usual keyboard of a row of tabs)
  subtabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const all = [...subtabs.querySelectorAll('.subtab')];
    const to = all[(all.indexOf(document.activeElement) + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    if (!to) return;
    e.preventDefault();
    const id = to.dataset.tab;
    to.click();
    subtabs.querySelector(`.subtab[data-tab="${CSS.escape(id)}"]`)?.focus();
  });
  HS.nav = {
    RAIL,
    PARENT,
    order: () => [...KEYS],
    current: () => current,
    placeOf,
    /** A tab for a place of the rail (see TABS above): HS.nav.addTab('shop', { id: 'season', page: 'season', label: 'Sezon', icon: 'fire', order: 1 }) */
    addTab(place, tab) {
      TABS[place] = [...(TABS[place] ?? []).filter((t) => t.id !== tab.id), tab];
      if (current) drawTabs();
    },
    tabs: (place) => [...(TABS[place] ?? [])],
    /** Something the tabs show changed (which one is on, a badge). */
    drawTabs: () => current && drawTabs(),
    /** The page inside the open one changed without drawing it again (a tab of the instance's own page): the rail, the scene and „Wróć” follow. */
    at(id) {
      if (id === current) return;
      current = id;
      drawNav();
      HS.scene?.page(id);
      bus.emit('view', id);
    },
  };

  /*
   * „Teraz”: what the launcher is busy with, in a small dock under the page – a game that runs (how long, „Zatrzymaj”, a
   * click opens its Konsola), the player's own server and a download with its bar. A download's progress comes ten times a second: it only
   * moves the text and the bar of its row, the row itself stays (a button replaced under the mouse eats the click).
   */
  const activityBox = h('div.activity', { id: 'activity' });
  document.getElementById('now').append(activityBox);
  const since = new Map(); // instance id → when its game was seen running (not known for a game older than this window)
  let task = null; // the launcher's own long job: { label, pct }
  const gameLine = (id) => {
    const run = state.running.get(id);
    if (run === 'preparing') return state.progress.get(id)?.label ?? 'Przygotowanie…';
    if (run === 'starting') return 'Uruchamianie gry…';
    if (state.benchmarks.has(id)) return 'Trwa test FPS';
    // (in the first minute just „W grze”)
    const ms = since.has(id) ? Date.now() - since.get(id) : 0;
    return ms >= 60_000 ? `W grze · ${HS.fmt.duration(ms)}` : 'W grze';
  };
  async function openConsole(id) {
    if (state.instance?.id !== id) await state.selectInstance(id).catch(() => {});
    go('console');
  }
  function drawActivity() {
    for (const id of since.keys()) if (state.running.get(id) !== 'running') since.delete(id);
    // (on Graj the dock itself shows the picked instance – its download, that it runs, „Zatrzymaj”)
    const games = [...state.running.keys()].filter((id) => !(current === 'home' && id === state.instance?.id)).map((id) => state.instances.find((i) => i.id === id)).filter(Boolean);
    const rows = games.map((i) => {
      const run = state.running.get(i.id);
      const pct = run === 'preparing' ? state.progress.get(i.id)?.percent : null;
      return h(
        `div.act-row.game.${run}`,
        { dataset: { act: i.id } },
        h(
          'button.act-main',
          { type: 'button', title: 'Pokaż Konsolę tej gry', onclick: () => openConsole(i.id) },
          h('span.act-tile', HS.tile(i, 26), run === 'preparing' ? null : h('i.act-dot', { 'aria-hidden': 'true' })),
          h('span.act-txt', HS.raw(h('b.ellipsis', i.name)), h('small.ellipsis', gameLine(i.id))),
        ),
        run === 'preparing'
          ? h('span.act-pct', pct == null ? '' : `${pct}%`)
          : h('button.btn.ghost.sm.icon.act-stop', { type: 'button', title: 'Zatrzymaj grę', 'aria-label': 'Zatrzymaj grę', onclick: () => HS.stop(i.id) }, icon('stop')),
        run === 'preparing' ? h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })) : null,
      );
    });
    // (the page „Mój serwer” says all of this itself – and „Zatrzymaj” stands at its top)
    const server = HS.hostUi.active();
    if (server && !(current === 'host' && HS.hostUi.onPage()?.id === server.id)) {
      const words = { preparing: server.progress?.label ?? 'Przygotowanie…', starting: 'Uruchamia się…', running: server.players.length ? `Graczy: ${server.players.length}` : 'Serwer działa', stopping: 'Zamykam serwer…' };
      const pct = server.state === 'preparing' ? server.progress?.percent : null;
      rows.push(
        h(
          `div.act-row.game.${server.state === 'preparing' ? 'preparing' : 'running'}`,
          { dataset: { act: 'host' } },
          h('button.act-main', { type: 'button', title: 'Pokaż Twój serwer', onclick: () => HS.hostUi.open(server.id) }, h('span.act-tile', h('span.tile', { style: { '--s': '26px' } }, icon('server')), h('i.act-dot', { 'aria-hidden': 'true' })), h('span.act-txt', HS.raw(h('b.ellipsis', server.name)), h('small.ellipsis', words[server.state]))),
          pct != null ? h('span.act-pct', `${pct}%`) : server.state === 'running' ? h('button.btn.ghost.sm.icon.act-stop', { type: 'button', title: 'Zatrzymaj serwer', 'aria-label': 'Zatrzymaj serwer', onclick: () => HS.hostUi.stop(server) }, icon('stop')) : null,
        ),
      );
    }
    if (task) {
      rows.push(
        h(
          'div.act-row.task',
          h('span.act-tile', h('span.spinner')),
          h('span.act-txt', h('b.ellipsis', task.label ?? 'Pobieranie…')),
          task.pct != null ? h('span.act-pct', `${task.pct}%`) : null,
          h(`div.progress${task.pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${task.pct ?? 0}%` } })),
        ),
      );
    }
    clear(activityBox, rows.length ? h('div.act-card.glass', { role: 'status', 'aria-label': 'Teraz' }, rows) : null);
  }
  /** A download moved on: only the words and the bar of its row. */
  function moveActivity(p) {
    const row = activityBox.querySelector(`.act-row.game[data-act="${CSS.escape(p?.instanceId ?? '')}"]`);
    if (!row || state.running.get(p.instanceId) !== 'preparing') return;
    const pct = p.percent;
    row.querySelector('small').textContent = p.label ?? 'Przygotowanie…';
    const num = row.querySelector('.act-pct');
    if (num) num.textContent = pct == null ? '' : `${pct}%`;
    const bar = row.querySelector('.progress');
    bar?.classList.toggle('indeterminate', pct == null);
    bar?.firstElementChild?.style.setProperty('--w', `${pct ?? 0}%`);
  }
  // „W grze · 12 min” counts on by itself while a game runs.
  setInterval(() => {
    for (const id of since.keys()) {
      const line = activityBox.querySelector(`.act-row.game[data-act="${CSS.escape(id)}"] small`);
      if (line && state.running.get(id) === 'running') line.textContent = gameLine(id);
    }
  }, 30_000);
  /* ── the community: a small round button in the title bar, and a line in the account's window ── */
  const discordBtn = document.getElementById('tb-discord');
  let discord = null;
  const discordLine = () =>
    discord && !discord.invalid
      ? h(
          'button.discord-mini',
          { type: 'button', onclick: () => HS.open(discord.url), title: `Dołącz do ${discord.name}` },
          icon('discord'),
          h('div.grow', { style: { minWidth: 0 } }, h('b.ellipsis', 'Dołącz do Discorda'), h('small', discord.online != null ? [h('i.dot.discord', { style: { width: '7px', height: '7px' } }), `${HS.fmt.num(discord.online)} online`] : 'Pomoc i społeczność')),
          icon('chevron-right'),
        )
      : null;
  function setDiscord(d) {
    discord = d;
    discordBtn.hidden = !d || Boolean(d.invalid);
    clear(discordBtn, icon('discord'), d?.online != null ? h('i.dot', { 'aria-hidden': 'true' }) : null);
    discordBtn.title = d?.online != null ? `Dołącz do Discorda · ${HS.fmt.num(d.online)} online` : 'Dołącz do Discorda';
  }
  discordBtn.addEventListener('click', () => discord && HS.open(discord.url));

  /* ── the account in the title bar: a click opens its window – the accounts, help, the version ── */
  const accountBox = document.getElementById('tb-account');
  function drawAccount() {
    const a = state.account;
    clear(
      accountBox,
      h(
        `button.account-chip.pill.glass${a?.needsLogin ? '.warn' : ''}${a ? '' : '.login'}`,
        { type: 'button', onclick: (e) => accountMenu(e.currentTarget), title: a?.needsLogin ? 'Sesja wygasła – zaloguj się ponownie' : 'Konta', 'aria-haspopup': 'menu' },
        a ? HS.head(a, 24) : icon('user'),
        h('span.name', a ? HS.raw(h('b', a.name)) : h('b', 'Zaloguj się'), a && HS.plusOn() ? h('span.plus-badge', { title: 'Hammer+ jest aktywny na tym koncie', 'aria-label': 'Hammer+' }, '+') : null),
        icon('chevron-down'),
      ),
    );
  }
  function accountMenu(anchor) {
    const close = (fn) => () => (document.querySelector('.account-menu')?.remove(), fn());
    HS.menu(
      anchor,
      [
        ...state.accounts.map((a) => ({ node: HS.head(a, 24), label: a.name, raw: true, hint: a.needsLogin ? 'wygasło' : null, on: a.id === state.account?.id, onClick: () => state.setSettings({ selectedAccount: a.id }).then(() => state.refreshAccounts()) })),
        ...(state.accounts.length ? ['-', { icon: 'user-plus', label: 'Dodaj konto', onClick: login }, { icon: 'gear', label: 'Zarządzaj kontami', onClick: () => (go('settings'), HS.settingsUi.show('accounts')) }] : [{ icon: 'microsoft', label: 'Zaloguj się kontem Microsoft', onClick: login }]),
      ],
      {
        cls: 'account-menu',
        foot: h(
          'div.acc-foot',
          discordLine(),
          h(
            'div.acc-links',
            h('button.report-link', { type: 'button', title: 'Coś nie działa? Wyślij zgłoszenie do zespołu', onclick: close(() => HS.reportUi.open()) }, icon('bullhorn'), h('span', 'Zgłoś błąd')),
            h('button.keys-link', { type: 'button', title: 'Skróty klawiszowe – zobacz wszystkie (klawisz ?)', onclick: close(() => HS.paletteUi.shortcuts()) }, icon('keyboard'), h('span', 'Skróty')),
          ),
          h('div.version-tag', h('span.version-name', `Hammer Launcher v${state.info?.version ?? ''}`, HS.betaPill())),
        ),
      },
    );
  }

  /* ── router ── */
  function go(id, { back = false, again = false } = {}) {
    if (!HS.views[id]) id = 'home';
    cleanup?.();
    cleanup = null;
    if (!back && current && current !== id) {
      trail.push(current);
      if (trail.length > 40) trail.shift();
    }
    current = id;
    const view = document.getElementById('view');
    view.scrollTop = 0;
    view.dataset.page = id;
    HS.scene?.page(id);
    try {
      cleanup = (IN_INSTANCE[id] ? HS.instanceUi.render(view, IN_INSTANCE[id], { again }) : HS.views[id].render(view)) ?? null;
    } catch (err) {
      console.error(err);
      clear(view, h('div.page', HS.empty('warning', 'Coś poszło nie tak', err.message)));
    }
    drawNav();
    bus.emit('view', id);
  }
  HS.go = go;
  /** „Wróć”: the page the player came from (the start screen when there is none). */
  HS.back = () => go(trail.pop() ?? 'home', { back: true });
  /** Draws the open tab again where it is (after Hammer+ went on or off, or a copy from the cloud changed things). */
  HS.refreshView = () => {
    const view = document.getElementById('view');
    const top = view.scrollTop;
    go(current, { again: true });
    view.scrollTop = top;
  };

  /* ── Hammer+ status: from the launcher at the start, and whenever it changes (a code, another account, the code ran out) ── */
  async function setPlus(st) {
    const was = HS.plusOn();
    state.plus = st;
    // The player's own background is only handed out while Hammer+ is active.
    state.backgroundUrl = st?.active ? ((await api.theme.background().catch(() => null))?.url ?? null) : null;
    HS.applyTheme();
    drawAccount();
    bus.emit('plus', st);
    if (was !== HS.plusOn()) bus.emit('looks'); // (what Hammer+ lends goes on or comes off the figure)
    if (current && (was !== HS.plusOn() || current === 'plus')) HS.afterPress(HS.refreshView);
  }
  HS.setPlus = setPlus;
  api.on('plus:status', setPlus);
  // the website told what the account holds (seconds after a start, a game that ended…): the figures and an open Szafa follow
  // „Wygląd menu w grze” picked in the game's panel: Ustawienia → Gra shows it too
  api.on('menus:changed', async () => {
    state.settings = await api.settings.get().catch(() => state.settings);
    bus.emit('settings', state.settings);
  });
  // a clip saved in the game: an open Galeria shows it
  api.on('clips:new', () => bus.emit('clips'));
  api.on('codes:changed', () => {
    bus.emit('looks');
    bus.emit('codes');
  });
  /** A longer Hammer+ code (a renewal or a referral reward) is picked up from the shop by itself. */
  async function refreshPlus() {
    const res = await api.plus.renew?.().catch(() => null);
    if (!(res?.renewed || res?.restored) || !res.status?.active) return;
    await setPlus(res.status);
    if (res.restored) return void plusRestored(res.status);
    toast('ok', res.status.until ? `Hammer+ przedłużony – działa do ${HS.fmt.date(res.status.until * 1000)}.` : 'Hammer+ przedłużony – działa teraz bezterminowo.', 7000);
  }
  /** Hammer+ belongs to the Minecraft account: on this computer it came back from the shop by itself (services → restorePlus). */
  function plusRestored(st) {
    const who = st.account?.name ?? '';
    toast('ok', st.until ? `Hammer+ wrócił z Twojego konta ${who} – działa do ${HS.fmt.date(st.until * 1000)}.` : `Hammer+ wrócił z Twojego konta ${who} – działa bezterminowo.`, 8000);
  }
  api.on('plus:restored', async (st) => {
    await setPlus(st);
    plusRestored(st);
  });
  /** „Prezent dla Ciebie!”: the team gave this account something without a code (views/codegift.js). */
  api.on('gifts:new', (list) => HS.codeGift.presents(list));
  const askPresents = () => api.codes.presents?.().catch(() => null);
  /** Its note on the screen was clicked: the present's window comes by itself; with none, the page where it lies. */
  function openGifts({ page, thing } = {}) {
    askPresents();
    if (page === 'skin' || page === 'shop') HS.go(page);
    if (page === 'catalog') {
      // (a thing of the „Lista życzeń” that costs less now: its shelf, and its window over it)
      HS.shopUi.openCatalog('wish');
      if (typeof thing === 'string') Promise.resolve(HS.shopUi.load()).then(() => HS.shopUi.entryOf(thing) && HS.shopUi.itemDialog(thing)).catch(() => null);
    }
  }
  api.on('gifts:open', openGifts);
  setTimeout(askPresents, 7000);
  setInterval(askPresents, 6 * 3600_000);

  HS.refreshPlus = refreshPlus;
  setTimeout(refreshPlus, 5000); // soon after start: on a second computer the account's Hammer+ comes back by itself
  setInterval(refreshPlus, 6 * 3600_000);

  /* ── login ── */
  let loggingIn = false;
  async function login() {
    if (loggingIn) return;
    loggingIn = true;
    toast('info', 'Otwieram okno logowania Microsoft…', 3000);
    try {
      const acc = await api.accounts.login();
      await state.refreshAccounts();
      toast('ok', `Zalogowano jako ${acc.name}. Miłej gry!`);
    } catch (err) {
      toast('err', err.message, 7000);
    } finally {
      loggingIn = false;
    }
  }
  HS.login = login;
  HS.loggingIn = () => loggingIn; // (the tutorial waits while the Microsoft sign-in window is open)

  /* ── play / stop ── */
  /**
   * `server` ("host:port") joins that server, `world` (a folder in saves/) opens that world, `join` the launcher's own server.
   * `benchmark` ({ seconds }) makes this start an FPS test in `world`: the game measures and closes by itself; { tune: goal } –
   * „Dostrój do mojego komputera”: it tries its settings there (views/tuning.js).
   */
  async function play(instanceId, { join = false, server = null, world = null, worldName = null, benchmark = null } = {}) {
    if (!state.account) {
      toast('warning', 'Najpierw zaloguj się kontem Microsoft.');
      return login();
    }
    if (state.account.needsLogin) {
      toast('warning', 'Sesja wygasła – zaloguj się ponownie.');
      return login();
    }
    if (state.running.has(instanceId)) return;
    // Marked as being prepared before the first wait: a second click (a double click on GRAJ) finds it and does nothing.
    state.crashes.delete(instanceId);
    state.logs.set(instanceId, []);
    state.running.set(instanceId, 'preparing');
    state.progress.set(instanceId, { label: 'Przygotowanie…', percent: null });
    if (benchmark) {
      state.benchmarks.add(instanceId);
      state.benchResults.delete(instanceId);
    }
    bus.emit('game');
    try {
      await state.selectInstance(instanceId);
      if (!(await HS.modScanUi.before(instanceId))) {
        // „Skaner modów”: a dangerous file, and the player said no
        state.running.delete(instanceId);
        state.benchmarks.delete(instanceId);
        return;
      }
      const res = benchmark ? await api.benchmark.start(instanceId, { world, worldName, seconds: benchmark.seconds, tune: benchmark.tune }) : await api.game.launch(instanceId, { join, server, world });
      if (state.running.get(instanceId) === 'preparing') state.running.set(instanceId, 'starting');
      if (benchmark?.tune != null) toast('info', 'Uruchamiam grę i dostrajam ją do tego komputera. Nie ruszaj jej – po około dwóch minutach zamknie się sama.', 9000);
      else if (benchmark) toast('info', `Uruchamiam test FPS (${benchmark.seconds} s). Nie zamykaj gry – po pomiarze zamknie się sama.`, 7000);
      else if (res?.memoryMb) toast('ok', `${server ? `Uruchamiam grę i łączę z ${server}` : 'Uruchamiam grę'} (${HS.fmt.mb(res.memoryMb)} RAM).`, 3000);
      // Minecraft older than 1.20 cannot open a world from the launcher.
      if (world && res && res.worldOpened === false) toast('info', `Ta wersja Minecrafta nie otwiera świata sama – wybierz „${worldName ?? world}” w grze: Tryb jednoosobowy.`, 9000);
    } catch (err) {
      state.running.delete(instanceId);
      state.benchmarks.delete(instanceId);
      toast('err', err.message, 8000);
      if (/zaloguj/i.test(err.message)) state.refreshAccounts();
    } finally {
      state.progress.delete(instanceId);
      bus.emit('game');
    }
  }
  HS.play = play;
  HS.stop = (id) => attempt(() => api.game.stop(id));

  /* ── events from the launcher ── */
  // Progress comes ten times a second while a game downloads. It has its own event: 'game' (a game started or
  // ended) makes whole lists draw themselves again, and a button replaced between the press and the release of
  // the mouse never gets its click.
  api.on('game:progress', (p) => {
    state.progress.set(p.instanceId, p);
    bus.emit('progress', p);
    moveActivity(p);
  });
  api.on('game:state', async (e) => {
    if (e.state === 'starting' || e.state === 'running') {
      state.running.set(e.instanceId, e.state);
      if (e.state === 'running' && !since.has(e.instanceId)) since.set(e.instanceId, Date.now());
      if (e.benchmark) state.benchmarks.add(e.instanceId); // an FPS test: the game closes by itself
    } else {
      state.running.delete(e.instanceId);
      state.benchmarks.delete(e.instanceId);
      if (e.state === 'crashed' && e.crash) {
        state.crashes.set(e.instanceId, e.crash);
        const crashed = e.instanceId;
        toast('err', `Gra się wyłączyła: ${e.crash.title}. Szczegóły w zakładce Konsola.`, 9000, { label: 'Zgłoś błąd', onClick: () => HS.reportUi.open({ instanceId: crashed, kind: 'crash' }) });
        // Konsola shows the selected instance – the explanation and the log belong to the one that crashed.
        if (state.instance?.id !== e.instanceId && state.instances.some((i) => i.id === e.instanceId)) await state.selectInstance(e.instanceId).catch(() => {});
        if (current !== 'console') go('console');
      }
      await state.refreshInstances().catch(() => {});
    }
    bus.emit('game');
  });
  api.on('game:log', (e) => {
    let list = state.logs.get(e.instanceId);
    if (!list) state.logs.set(e.instanceId, (list = []));
    list.push(e);
    if (list.length > 4000) list.splice(0, list.length - 4000);
    bus.emit('log', e);
  });
  let taskTimer = null;
  api.on('task:progress', (p) => {
    const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : null;
    const row = task ? activityBox.querySelector('.act-row.task') : null;
    task = { label: p.label ?? 'Pobieranie…', pct };
    if (row) {
      // the same job a step further: its words and its bar (the row stays where it is)
      row.querySelector('b').textContent = task.label;
      let num = row.querySelector('.act-pct');
      if (pct != null && !num) row.querySelector('.act-txt').after((num = h('span.act-pct')));
      if (num) num.textContent = pct == null ? '' : `${pct}%`;
      const bar = row.querySelector('.progress');
      bar.classList.toggle('indeterminate', pct == null);
      bar.firstElementChild.style.setProperty('--w', `${pct ?? 0}%`);
    } else drawActivity();
    clearTimeout(taskTimer);
    taskTimer = setTimeout(() => ((task = null), drawActivity()), pct === 100 ? 1500 : 30000);
  });
  api.on('toast', (t) => toast(t.kind ?? 'info', t.text, Number.isFinite(t.ms) ? Math.min(30_000, Math.max(2000, t.ms)) : undefined));
  // An instance appeared or is complete: a copy („Duplikuj”) or a modpack install that began or ended – also one
  // started from another screen. The lists show it as „Kopiowanie…” / „Instalowanie…” while it is being made.
  api.on('instances:changed', () => state.refreshInstances().catch(() => {}));

  /* ── Test FPS: the game of a test closed – the result (or why there is none) goes to the card in Optymalizacja ── */
  api.on('benchmark:done', (res) => {
    state.benchmarks.delete(res.instanceId);
    // „Dostrój do mojego komputera”: its result is a window of its own (views/tuning.js)
    if (res.tuning || res.tuned) {
      bus.emit('game');
      bus.emit('tuned', res);
      const i = state.instances.find((x) => x.id === res.instanceId);
      if (i) HS.tuneUi.done(i, res);
      return;
    }
    state.benchResults.set(res.instanceId, res);
    bus.emit('benchmark', res);
    bus.emit('game');
    const look = current === 'optimize' && state.instance?.id === res.instanceId ? null : { label: 'Zobacz wynik', onClick: () => HS.openBenchmark(res.instanceId) };
    if (res.ok) toast('ok', `Test FPS zakończony: średnio ${HS.fmt.fps(res.run.avg)} FPS${res.comparison ? ` (${res.comparison.text})` : ''}.`, 9000, look);
    else toast('warning', 'Test FPS nie został ukończony.', 9000, look ? { ...look, label: 'Zobacz dlaczego' } : null);
  });
  /** Opens Optymalizacja for an instance with the „Test FPS” card in view. */
  HS.openBenchmark = async (instanceId) => {
    if (instanceId && state.instance?.id !== instanceId) await state.selectInstance(instanceId);
    HS.benchUi.show();
    go('optimize');
  };

  /* ── „Podsumowanie gry” after a session, and mod updates found in the background ── */
  api.on('play:summary', (summary) => {
    state.playSummary = summary ?? null;
    bus.emit('summary', state.playSummary);
  });
  api.on('updates:status', (status) => {
    state.updates = status ?? { checkedAt: null, total: 0, instances: [] };
    bus.emit('updates', state.updates);
  });
  /** Opens the installed mods of an instance, where its updates are listed. */
  HS.openUpdates = async (instanceId) => {
    if (instanceId && state.instance?.id !== instanceId) await state.selectInstance(instanceId);
    HS.modsUi.open('installed');
    go('mods');
  };

  /* ── the shop's message: a bar under the title bar, on every screen ── */
  const alertBar = document.getElementById('alert-bar');
  const ALERT_ICONS = { info: 'bullhorn', warning: 'warning', critical: 'warning' };
  let alertTimer = null;
  function drawAlert() {
    clearTimeout(alertTimer);
    const a = state.feed?.alert;
    const left = a?.until != null ? a.until - Date.now() : null;
    if (!a || (left != null && left <= 0)) {
      alertBar.hidden = true;
      return clear(alertBar);
    }
    // Past its time the message goes by itself, also when the launcher just stays open.
    if (left != null) alertTimer = setTimeout(drawAlert, Math.min(left + 500, 2 ** 31 - 1));
    alertBar.className = `alert-bar ${a.level}`;
    alertBar.hidden = false;
    clear(
      alertBar,
      icon(ALERT_ICONS[a.level] ?? 'bullhorn'),
      HS.raw(h('div.txt', { title: a.text }, a.text)), // the shop's own words
      a.url ? h('button.btn.sm', { type: 'button', onclick: () => HS.open(a.url) }, 'Więcej', icon('external')) : null,
      // A critical message stays until the shop takes it down.
      a.level === 'critical'
        ? null
        : h(
            'button.btn.ghost.sm.icon',
            {
              type: 'button',
              title: 'Zamknij komunikat',
              'aria-label': 'Zamknij komunikat',
              onclick: () => {
                state.feed = { ...state.feed, alert: null };
                drawAlert();
                api.news
                  .closeAlert()
                  .then(setFeed)
                  .catch(() => {});
              },
            },
            icon('close'),
          ),
    );
  }
  /** Aktualności, the message and the newest version as the launcher knows them now. */
  function setFeed(feed) {
    if (!feed) return;
    const season = HS.seasonNow();
    state.feed = feed;
    drawAlert();
    if (HS.seasonNow() !== season) HS.applyTheme(); // the shop switched the seasonal look on or off (Święta)
    bus.emit('feed', feed);
  }
  api.on('news:update', setFeed);

  /* ── the launcher's own update: the card on the start screen, Ustawienia, and the required-update window ── */
  function setSelfUpdate(st) {
    if (!st) return;
    state.selfUpdate = st;
    bus.emit('selfupdate', st);
    HS.updateUi.syncRequired();
  }
  HS.setSelfUpdate = setSelfUpdate;
  api.on('selfupdate:state', setSelfUpdate);
  bus.on('game', () => HS.updateUi.syncRequired());

  api.on('cloud:conflict', (c) => HS.plusUi.cloudConflict(c));
  api.on('cloud:synced', () => bus.emit('cloud'));
  let unread = 0;
  bus.calm('chat', () => HS.chatUi.unread() !== unread && ((unread = HS.chatUi.unread()), drawNav())); // Czat: the messages not read yet (views/chat.js)
  bus.calm('friends', () => drawNav()); // Znajomi: the badge with the invitations waiting (views/friends.js)
  // A game started or ended (the launcher said so, or GRAJ was pressed): the menu's marks and „Teraz” follow.
  bus.calm('game', () => (drawNav(), drawActivity()));
  // „Mój serwer”: its light in the menu and its row in „Teraz” (views/host.js)
  bus.calm('host', () => (drawNav(), drawActivity()));
  bus.calm('instances', () => state.running.size && drawActivity()); // (a running instance renamed, another one picked)
  bus.on('view', () => (state.running.size || HS.hostUi.active()) && drawActivity());

  bus.calm('accounts', drawAccount);
  bus.calm('season', drawNav); // a reward to take (or taken): the badge on the Sklep and on its tab „Sezon”
  bus.on('accounts', () => loadWallet(true)); // młotki belong to the Minecraft account
  bus.on('plus', () => loadWallet(true)); // …and the daily ones come with Hammer+
  bus.calm('hammers', () => drawNav()); // Sklep: the gift badge while the day's młotki wait
  bus.on('settings', drawAccount);
  bus.on('settings', drawSpeaker);
  bus.on('settings', () => HS.applyTheme());

  /* ── start ── */
  (async () => {
    try {
      state.info = await api.app.info();
      state.settings = await api.settings.get();
      state.plus = state.info.plus ?? null;
      state.backgroundUrl = HS.plusOn() ? ((await api.theme.background().catch(() => null))?.url ?? null) : null;
      HS.applyTheme();
      state.accounts = await api.accounts.list();
      await state.refreshInstances();
      for (const id of await api.game.running()) state.running.set(id, 'running');
      drawActivity();
      for (const id of await api.benchmark.running()) state.benchmarks.add(id);
      state.playSummary = await api.play.summary();
      state.updates = await api.updates.status();
      state.selfUpdate = await api.selfUpdate.status();
    } catch (err) {
      toast('err', err.message, 8000);
    }
    // „BETA” right after the name in the title bar, and in the window's title.
    if (HS.isBeta()) {
      document.querySelector('.tb-brand span')?.after(HS.betaPill());
      document.title = `${state.info?.config?.name ?? 'Hammer Launcher'} (beta)`;
    }
    // Aktualności and the shop's message come in the background – the start never waits for the shop.
    api.news
      .feed()
      .then(setFeed)
      .catch(() => {});
    drawAccount();
    drawSpeaker();
    HS.hostUi.load().catch(() => null); // Mój serwer: a server may be running since before the window was opened
    loadWallet();
    setInterval(() => document.hidden || loadWallet(), 30 * 60_000); // a new day: the daily młotki wait again
    HS.chatUi.start(); // Czat: the number of messages not read yet beside its name in the menu
    HS.sound.start(); // the launcher's music, quietly (Ustawienia → Dźwięk i powiadomienia)
    HS.community.discord().then(setDiscord);
    setInterval(() => HS.community.discord().then(setDiscord), 5 * 60_000);
    go('home');
    document.getElementById('app').classList.remove('booting');
    HS.updateUi.syncRequired();
    if (!state.instances.length) {
      try {
        const created = await api.instances.ensureDefault();
        if (created) {
          state.settings = await api.settings.get();
          await state.refreshInstances();
          toast('ok', `Gotowa instancja „${created.name}” (Minecraft ${created.mcVersion}). Kliknij GRAJ!`, 6000);
          HS.officialUi.offerOptions(created); // the player's keys and settings from the official Minecraft, if there is one
        }
      } catch (err) {
        toast('warning', `Nie udało się utworzyć instancji startowej: ${err.message}`, 7000);
      }
    }
    // Chmura (Hammer+, when switched on): fetch what another computer sent. Quiet when there is nothing to say.
    api.cloud
      .startup()
      .then((res) => HS.plusUi.cloudResult(res, { auto: true }))
      .catch(() => {});
    // An invitation the launcher was started with (a click on hammer://join?…) – asked for once the window is ready.
    api.invite
      .pending()
      .then((link) => link && HS.inviteUi.fromLink(link))
      .catch(() => {});
    // „Skrót na pulpicie” / the Jump List started the launcher: its game starts now. A friend's note clicked while the
    // window was closed: Znajomi.
    api.shortcuts
      .pending()
      .then((p) => {
        if (p?.shortcut) playShortcut(p.shortcut);
        else if (p?.friends) openFriends(p.friends);
        else if (p?.chat) HS.chatUi.openRoom(p.chat);
        else if (p?.gpu) openGpuHelp(p.gpu);
        else if (p?.gifts) openGifts(p.gifts);
      })
      .catch(() => {});
    HS.tourUi.auto(); // Samouczek: once for a player who has not seen it, when no dialog is open (views/tour.js)
  })();

  // An invitation clicked while the launcher is open: the window is in front already – ask the player.
  api.on('invite:link', (link) => HS.inviteUi.fromLink(link));

  /* ── Skróty: a desktop shortcut or the Jump List starts its instance (and joins its server) ── */
  async function playShortcut(target) {
    const instance = state.instances.find((i) => i.id === target?.instanceId);
    if (!instance) return void toast('warning', 'Tej instancji już nie ma – utwórz nowy skrót w menu instancji (Instancje → ⋯).', 9000);
    if (state.running.has(instance.id)) return void toast('info', 'Ta instancja już działa.');
    await play(instance.id, { server: target.server ?? null });
  }
  api.on('shortcut:play', playShortcut);

  /* ── „Znajomy wszedł do gry”: in front of the launcher a toast, from the note in the corner Znajomi or „Dołącz” ── */
  function openFriends({ join } = {}) {
    if (join) HS.friendsUi.joinByMc(join);
    else go('friends');
  }
  api.on('friends:open', openFriends);

  /* ── „Gra działa na słabszej karcie”: Optymalizacja shows how to give Java the fast card (views/optimize.js) ── */
  async function openGpuHelp({ instanceId } = {}) {
    if (instanceId && state.instance?.id !== instanceId && state.instances.some((i) => i.id === instanceId)) await state.selectInstance(instanceId).catch(() => {});
    HS.optimizeFocus = 'gpu';
    go('optimize');
  }
  api.on('gpu:help', openGpuHelp);
  // In front of the launcher: a toast (behind it main.js puts a note above the game).
  api.on('game:gpu', (g) => {
    if (!g?.wrong || !document.hasFocus()) return;
    toast('warning', 'Gra działa na słabszej karcie graficznej – stąd mało FPS.', 12000, { label: 'Jak naprawić', onClick: () => openGpuHelp(g) });
  });
  api.on('friends:started', (note) => {
    if (!note?.title) return;
    toast('info', note.title, 9000, note.join ? { label: 'Dołącz', onClick: () => HS.friendsUi.joinByMc(note.join) } : { label: 'Zobacz', onClick: () => go('friends') });
  });

  /* ── a .hammerpack file dropped anywhere on the window opens its preview ── */
  const droppedRecipe = (e) => [...(e.dataTransfer?.files ?? [])].find((f) => /\.hammerpack$/i.test(f.name));
  const dragsFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  // (capture: the tabs with their own drop areas – Mody, Skórka – never see a recipe file)
  window.addEventListener('dragover', (e) => dragsFiles(e) && e.preventDefault());
  window.addEventListener(
    'drop',
    (e) => {
      const file = droppedRecipe(e);
      if (!file) return void (dragsFiles(e) && e.preventDefault()); // any other file: the tab's own handler, never a page load
      e.preventDefault();
      e.stopPropagation();
      // The tab's own drop area never hears about this drop – tell it the drag is over, so its highlight goes away.
      for (const el of document.querySelectorAll('.dragging')) for (let n = 0; n < 8; n += 1) el.dispatchEvent(new Event('dragleave'));
      const filePath = api.pathForFile(file);
      if (filePath) HS.shareUi.openFile(filePath);
      else toast('err', 'Nie udało się odczytać upuszczonego pliku.');
    },
    true,
  );

  /*
   * The keyboard: Ctrl+K – Szukaj (the palette), Ctrl+1…9 and Ctrl+0 – the places of the rail and two more (KEYS), Ctrl+, –
   * Ustawienia, Ctrl+N – a new instance, Alt+← – back, ? – the sheet with all of these (views/palette.js).
   */
  const typing = (el) => Boolean(el?.closest?.('input, textarea, select, [contenteditable]'));
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    // Not under an open window (a dialog, the required update) or the tutorial: the page behind would change unseen.
    // (.lightbox: the big picture of Galeria lies over the page like a window)
    const covered = Boolean(document.querySelector('.overlay,.lightbox')) || HS.tourUi?.active?.();
    if (mod && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (HS.paletteUi.isOpen()) HS.paletteUi.close();
      else if (!covered) HS.paletteUi.open();
      return;
    }
    if (covered) return;
    const tab = /^[0-9]$/.test(e.key) ? KEYS[(Number(e.key) + 9) % 10] : null;
    if (mod && tab) {
      e.preventDefault();
      go(tab);
    } else if (mod && e.key === ',') {
      e.preventDefault();
      go('settings');
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      HS.editInstance();
    } else if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      HS.back();
    } else if (e.key === '?' && !mod && !typing(e.target)) {
      e.preventDefault();
      HS.paletteUi.shortcuts();
    }
  });
})();
