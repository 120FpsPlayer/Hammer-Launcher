'use strict';
/* Hammer Launcher – app shell: window buttons, sidebar, router, game events, PLAY / login. */

(() => {
  const { api, h, clear, icon, bus, state, toast, attempt } = HS;

  const NAV = ['home', 'instances', 'mods', 'servers', 'friends', 'worlds', 'optimize', 'skin', 'shop', 'gallery', 'console', 'settings'];
  let current = null;
  let cleanup = null;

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

  /* ── sidebar ── */
  const nav = document.getElementById('nav');
  const foot = document.getElementById('sidebar-foot');
  function drawNav() {
    const running = state.running.size;
    clear(
      nav,
      NAV.map((id) => {
        const v = HS.views[id];
        return h(
          `button.nav-item${current === id ? '.active' : ''}`,
          { onclick: () => go(id), 'aria-current': current === id ? 'page' : null },
          icon(v.icon),
          v.title,
          id === 'console' && running ? h('span.nav-badge', { title: 'Gra działa' }, String(running)) : null,
          id === 'friends' && state.friendsIncoming ? h('span.nav-badge', { title: 'Zaproszenia do znajomych' }, String(state.friendsIncoming)) : null,
          id === 'shop' && HS.shopUi.current()?.plus && HS.shopUi.current().daily.available ? h('span.nav-badge.gift', { title: 'Twoje codzienne młotki czekają' }, icon('gift')) : null,
        );
      }),
    );
  }
  const taskBox = h('div');
  const discordBox = h('div');
  function drawDiscordMini(d) {
    if (!d || d.invalid) return clear(discordBox);
    clear(
      discordBox,
      h(
        'button.discord-mini',
        { onclick: () => HS.open(d.url), title: `Dołącz do ${d.name}` },
        icon('discord'),
        h('div.grow', { style: { minWidth: 0 } }, h('b.ellipsis', 'Dołącz do Discorda'), h('small', d.online != null ? [h('i.dot.discord', { style: { width: '7px', height: '7px' } }), `${HS.fmt.num(d.online)} online`] : 'Pomoc i społeczność')),
        icon('chevron-right'),
      ),
    );
  }
  function drawFoot() {
    const a = state.account;
    clear(
      foot,
      taskBox,
      discordBox,
      h(
        'button.account-chip',
        { onclick: (e) => accountMenu(e.currentTarget), title: 'Konta' },
        a ? HS.head(a, 36) : h('div.head', { style: { '--s': '36px' } }, icon('user')),
        h(
          'div.meta',
          h('div.name', a ? HS.raw(h('b', a.name)) : h('b', 'Zaloguj się'), a && HS.plusOn() ? h('span.plus-badge', { title: 'Hammer+ jest aktywny na tym koncie', 'aria-label': 'Hammer+' }, '+') : null),
          h('small', a ? (a.needsLogin ? 'Sesja wygasła' : 'Konto Microsoft') : 'Konto Microsoft'),
        ),
        icon('chevron-down'),
      ),
      h('div.version-tag', `Hammer Launcher v${state.info?.version ?? ''}`, HS.betaPill(), h('button.report-link', { type: 'button', title: 'Coś nie działa? Wyślij zgłoszenie do zespołu', 'aria-label': 'Zgłoś błąd', onclick: () => HS.reportUi.open() }, icon('bullhorn'), h('span', 'Zgłoś błąd'))),
    );
  }
  function accountMenu(anchor) {
    if (!state.accounts.length) return login();
    HS.menu(anchor, [
      ...state.accounts.map((a) => ({ node: HS.head(a, 24), label: a.name, raw: true, hint: a.needsLogin ? 'wygasło' : null, on: a.id === state.account?.id, onClick: () => state.setSettings({ selectedAccount: a.id }).then(() => state.refreshAccounts()) })),
      '-',
      { icon: 'user-plus', label: 'Dodaj konto', onClick: login },
      { icon: 'gear', label: 'Zarządzaj kontami', onClick: () => go('settings') },
    ]);
  }

  /* ── router ── */
  function go(id) {
    if (!HS.views[id]) id = 'home';
    cleanup?.();
    cleanup = null;
    current = id;
    const view = document.getElementById('view');
    view.scrollTop = 0;
    try {
      cleanup = HS.views[id].render(view) ?? null;
    } catch (err) {
      console.error(err);
      clear(view, h('div.page', HS.empty('warning', 'Coś poszło nie tak', err.message)));
    }
    drawNav();
    bus.emit('view', id);
  }
  HS.go = go;
  /** Draws the open tab again where it is (after Hammer+ went on or off, or a copy from the cloud changed things). */
  HS.refreshView = () => {
    const view = document.getElementById('view');
    const top = view.scrollTop;
    go(current);
    view.scrollTop = top;
  };

  /* ── Hammer+ status: from the launcher at the start, and whenever it changes (a code, another account, the code ran out) ── */
  async function setPlus(st) {
    const was = HS.plusOn();
    state.plus = st;
    // The player's own background is only handed out while Hammer+ is active.
    state.backgroundUrl = st?.active ? ((await api.theme.background().catch(() => null))?.url ?? null) : null;
    HS.applyTheme();
    drawFoot();
    bus.emit('plus', st);
    if (current && (was !== HS.plusOn() || current === 'plus')) HS.refreshView();
  }
  HS.setPlus = setPlus;
  api.on('plus:status', setPlus);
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
   * `benchmark` ({ seconds }) makes this start an FPS test in `world`: the game measures and closes by itself.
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
    drawNav();
    try {
      await state.selectInstance(instanceId);
      const res = benchmark ? await api.benchmark.start(instanceId, { world, worldName, seconds: benchmark.seconds }) : await api.game.launch(instanceId, { join, server, world });
      if (state.running.get(instanceId) === 'preparing') state.running.set(instanceId, 'starting');
      if (benchmark) toast('info', `Uruchamiam test FPS (${benchmark.seconds} s). Nie zamykaj gry – po pomiarze zamknie się sama.`, 7000);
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
      drawNav();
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
  });
  api.on('game:state', async (e) => {
    if (e.state === 'starting' || e.state === 'running') {
      state.running.set(e.instanceId, e.state);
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
    drawNav();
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
    clear(
      taskBox,
      h(
        'div.card',
        { style: { padding: '12px' } },
        h('div.row', { style: { gap: '8px', marginBottom: '8px', fontSize: '12px' } }, h('span.spinner'), h('b.ellipsis.grow', p.label ?? 'Pobieranie…'), pct != null ? h('span.dim', `${pct}%`) : null),
        h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })),
      ),
    );
    clearTimeout(taskTimer);
    taskTimer = setTimeout(() => clear(taskBox), pct === 100 ? 1500 : 30000);
  });
  api.on('toast', (t) => toast(t.kind ?? 'info', t.text, Number.isFinite(t.ms) ? Math.min(30_000, Math.max(2000, t.ms)) : undefined));
  // An instance appeared or is complete: a copy („Duplikuj”) or a modpack install that began or ended – also one
  // started from another screen. The lists show it as „Kopiowanie…” / „Instalowanie…” while it is being made.
  api.on('instances:changed', () => state.refreshInstances().catch(() => {}));

  /* ── Test FPS: the game of a test closed – the result (or why there is none) goes to the card in Optymalizacja ── */
  api.on('benchmark:done', (res) => {
    state.benchmarks.delete(res.instanceId);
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
  bus.on('friends', () => drawNav()); // Znajomi: the badge with the invitations waiting (views/friends.js)

  bus.on('accounts', drawFoot);
  bus.on('accounts', () => loadWallet(true)); // młotki belong to the Minecraft account
  bus.on('plus', () => loadWallet(true)); // …and the daily ones come with Hammer+
  bus.on('hammers', () => drawNav()); // Sklep: the gift badge while the day's młotki wait
  bus.on('settings', drawFoot);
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
    drawFoot();
    drawSpeaker();
    loadWallet();
    setInterval(() => document.hidden || loadWallet(), 30 * 60_000); // a new day: the daily młotki wait again
    HS.sound.start(); // the launcher's music, quietly (Ustawienia → Dźwięk i powiadomienia)
    HS.community.discord().then(drawDiscordMini);
    setInterval(() => HS.community.discord().then(drawDiscordMini), 5 * 60_000);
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
        else if (p?.gpu) openGpuHelp(p.gpu);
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

  // Ctrl+1…9 switches tabs, Ctrl+0 opens the tenth.
  document.addEventListener('keydown', (e) => {
    const tab = /^[0-9]$/.test(e.key) ? NAV[(Number(e.key) + 9) % 10] : null;
    // Not under an open window (a dialog, the required update): the page behind it would change unseen.
    if ((e.ctrlKey || e.metaKey) && tab && !document.querySelector('.overlay')) {
      e.preventDefault();
      go(tab);
    }
  });
})();
