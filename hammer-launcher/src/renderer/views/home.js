'use strict';
/* Graj – the start screen: a rendered scene (js/scene.js „graj”) with the player's own figure standing in it, and on
   it only what one needs to play:
     · the dock along the bottom – the picked instance (a click changes it), the instances played last („Wróć do gry”),
       the season (views/season.js, when it is there), „Graj ze znajomymi” and GRAJ; while the game is being prepared
       the bar of the download takes the place of the season;
     · top right: the friends who are playing now and one calm card – „Nowości” (what needs the player's eye: a new
       version of the launcher, a world open to friends, a newer Minecraft, the summary of the last game, mod updates,
       the contest – then Aktualności), „Serwery” (Polecane serwery and the shop's own server) and „Więcej” (Hammer
       Client in the game, Discord, links, the shop). The card can be folded to its head and stays that way.
   Aktualności come from the shop (pinned items, tags, dates, a „nowe” mark) or are the built-in tips. */

(() => {
  const { api, h, clear, icon, fmt, LOADERS, tile, bus, state, open } = HS;

  function instanceLine(i) {
    if (!i) return 'Brak instancji';
    return `Minecraft ${i.mcVersion}${i.loader !== 'vanilla' ? ` · ${LOADERS[i.loader]?.name ?? i.loader}` : ''}`;
  }

  /** Played last first – the order of the picker and of „Wróć do gry”. */
  const byPlayed = () => [...state.instances].sort((a, b) => new Date(b.lastPlayed ?? 0) - new Date(a.lastPlayed ?? 0));

  function pickInstance(anchor) {
    HS.menu(anchor, [
      ...state.instances.map((i) => ({
        node: tile(i, 26),
        label: i.name,
        raw: true, // a name the player typed – never translated
        hint: i.pending ? HS.pendingHint(i) : `${i.mcVersion}${i.loader !== 'vanilla' ? ` ${LOADERS[i.loader]?.name}` : ''}`,
        on: i.id === state.instance?.id,
        onClick: () => state.selectInstance(i.id),
      })),
      '-',
      ...(state.instance ? [{ icon: 'arrow-right', label: 'Otwórz stronę instancji', hint: 'mody, światy, konsola', onClick: () => HS.instanceUi.open(state.instance.id) }] : []),
      { icon: 'plus', label: 'Nowa instancja…', onClick: () => HS.editInstance() },
    ]);
  }

  /** The tabs of the card on the right: [id, icon, label]. */
  const BOARD = [
    ['news', 'news', 'Nowości'],
    ['servers', 'server', 'Serwery'],
    ['more', 'grid', 'Więcej'],
  ];

  // „nowe”: items newer than what the start screen showed the last time. The mark stays for the whole visit –
  // it is measured against the time remembered when the screen was opened, and that is forgotten on leaving it.
  let seenBase = null;
  bus.on('view', (id) => {
    if (id !== 'home') seenBase = null;
  });

  function render(root) {
    const pickBox = h('div.dock-pick');
    const midBox = h('div.dock-mid');
    const actBox = h('div.dock-acts');
    const newsList = h('div.news', [1, 2, 3].map(() => h('div.skeleton', { style: { height: '64px' } })));
    const serverBody = h('div', h('div.skeleton', { style: { height: '60px' } }));

    /* ── the dock: the instance, what it is doing (or the season), GRAJ ── */
    function drawPlay() {
      const i = state.instance;
      const run = i ? state.running.get(i.id) : null;
      const live = run === 'running' || run === 'starting';
      const btn = h(
        `button.go.play-btn${live ? '.running' : ''}`,
        {
          type: 'button',
          // (an instance still being copied or installed cannot be started yet – the launcher would refuse it too)
          disabled: !i || run === 'preparing' || Boolean(!run && i?.pending),
          onclick: () => (live ? HS.stop(i.id) : HS.play(i.id)),
        },
        live
          ? [HS.line('stop'), 'ZATRZYMAJ']
          : run === 'preparing'
            ? [h('span.spinner'), 'PRZYGOTOWANIE']
            : i?.pending
              ? [h('span.spinner'), i.pending === 'copy' ? 'KOPIOWANIE' : 'INSTALOWANIE']
              : [HS.line('play'), 'GRAJ'],
      );
      clear(
        pickBox,
        h(
          'button.instance-pick',
          { type: 'button', onclick: (e) => pickInstance(e.currentTarget), title: 'Zmień instancję' },
          i ? tile(i, 64) : h('div.tile', { style: { '--s': '64px', '--c1': '#ffc68a', '--c2': '#e8650e' } }, icon('cube')),
          h('div', h('span.pick-name', i ? HS.raw(h('b', i.name)) : h('b', 'Brak instancji'), HS.line('down')), h('small', i ? instanceLine(i) : 'Utwórz pierwszą instancję, aby zagrać.')),
        ),
      );
      clear(actBox, i && !i.pending ? HS.lanUi.button(i) : null, btn); // „Graj ze znajomymi” – a world for friends through e4mc (views/lan.js)
      drawMid();
    }

    /** What the middle of the dock says: the download, that the game runs – otherwise the season and „Wróć do gry”. */
    const seasonBox = h('div.dock-season');
    const recentBox = h('div.dock-recent');
    const progressArea = h('div.dock-progress');
    function drawMid() {
      drawProgress();
      if (!midBox.childNodes.length) midBox.append(progressArea, recentBox, seasonBox);
    }

    /** What is downloading, or that the game runs. Only this part follows the download's progress. */
    function drawProgress() {
      const i = state.instance;
      const run = i ? state.running.get(i.id) : null;
      const prog = i ? state.progress.get(i.id) : null;
      const line = (label, text, bar, cls = '') => clear(progressArea, h('div.play-progress', h('div.label', h(`b${cls}`, label), text ? h('span', text) : null), bar));
      const moving = () => h('div.progress.indeterminate', h('i'));
      if (prog && run === 'preparing') {
        const pct = prog.percent;
        line(prog.label ?? 'Przygotowanie…', pct == null ? '' : `${pct}%`, h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })));
      } else if (run === 'starting') line('Uruchamianie gry…', 'okno Minecrafta zaraz się pojawi', moving());
      else if (!run && i?.pending) line(i.pending === 'copy' ? 'Launcher kopiuje tę instancję…' : 'Launcher instaluje tę paczkę modów…', 'GRAJ zadziała, gdy skończy', moving());
      else if (run === 'running') {
        // An FPS test (Więcej FPS → Test FPS): the game measures and closes by itself.
        const test = state.benchmarks.has(i.id);
        line('Gra działa', test ? 'Trwa test FPS – gra zamknie się sama' : 'miłej gry!', h('div.progress.full', h('i', { style: { '--w': '100%' } })), '.ok');
      } else clear(progressArea);
      midBox.classList.toggle('busy', progressArea.childNodes.length > 0); // (the season and „Wróć do gry” step aside)
    }

    /* ── „Wróć do gry”: the instances played last – one click plays, the right button shows everything else ── */
    function drawRecent() {
      // (the picked instance is the dock itself)
      const list = byPlayed().filter((i) => !i.pending && i.id !== state.instance?.id).slice(0, 3);
      if (!list.length) return clear(recentBox);
      return clear(
        recentBox,
        h('span.dock-label', 'Wróć do gry'),
        h(
          'div.recent-row',
          list.map((i) => {
            const run = state.running.get(i.id);
            const live = run === 'running' || run === 'starting';
            const when = live ? 'W grze' : i.lastPlayed ? fmt.ago(i.lastPlayed) : 'jeszcze nie grano';
            return h(
              `button.recent${live ? '.live' : ''}`,
              {
                type: 'button',
                disabled: run === 'preparing',
                dataset: { id: i.id },
                title: `${live ? 'Zatrzymaj grę' : 'Graj'}: ${i.name} · ${i.mcVersion} · ${when}`,
                'aria-label': `${live ? 'Zatrzymaj grę' : 'Graj'}: ${i.name}`,
                onclick: () => (live ? HS.stop(i.id) : HS.play(i.id)),
                oncontextmenu: (e) => (e.preventDefault(), HS.instanceActions.menu(i, e.currentTarget)),
              },
              tile(i, 44),
              h('i.recent-go', { 'aria-hidden': 'true' }, HS.line(live ? 'stop' : 'play')),
            );
          }),
        ),
      );
    }

    /* ── the season's bar (views/season.js): HS.seasonUi.mini(host) draws itself into the dock and returns „stop” ── */
    let stopSeason = null;
    const drawSeason = () => {
      stopSeason?.();
      stopSeason = null;
      clear(seasonBox);
      const got = HS.seasonUi?.mini?.(seasonBox) ?? null;
      if (got instanceof Node) seasonBox.append(got);
      else if (got?.el instanceof Node) seasonBox.append(got.el);
      stopSeason = typeof got === 'function' ? got : (got?.stop ?? null);
    };

    /* ── the player's own figure in the scene, the nickname and the title over it ── */
    const figureBox = h('div.home-figure');
    const plateBox = h('div.home-plate');
    let stopFigure = null;
    let figureFor = '';
    let stillFor = 0; // the height the still picture of the figure was drawn for
    figureBox.addEventListener('figure:head', () => placeFigure());
    function placeFigure() {
      const spot = HS.scene?.figure('graj');
      if (!spot || !figureBox.isConnected) return;
      // (a narrow or an upright window cuts the sides of the picture off: the player then stands further in, never under the rail)
      const at = { ...spot, x: Math.max(spot.x, 100 + spot.h * 0.28) };
      const stage = figureBox.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const height = at.h * 1.5; // (room over the head and at the sides: a hat, wings)
      const width = at.h * 1.35;
      Object.assign(figureBox.style, { left: `${at.x - stage.left - width / 2}px`, top: `${at.y - stage.top - height}px`, width: `${width}px`, height: `${height}px` });
      // (over the head – over the hat or the halo, when the figure says how high they reach)
      const over = parseFloat(figureBox.style.getPropertyValue('--fig-head'));
      const top = Math.min(at.y - stage.top - at.h * 1.08, over ? at.y - stage.top - height + over - at.h * 0.045 : Infinity);
      Object.assign(plateBox.style, { left: `${at.x - stage.left}px`, top: `${top}px` });
      if (stillFor && at.h > stillFor * 1.2) ((figureFor = null), drawFigure()); // (a much bigger window: the picture is drawn again, sharp)
    }
    async function drawFigure() {
      const a = state.account;
      const name = a?.name ?? null;
      if (!plateBox.isConnected) return;
      // the title worn over the nickname, as the game draws it (Szafa → Efekty → Tytuł)
      const plate = (title) => clear(plateBox, title ? HS.shopUi.titlePic(title.id, title.name) : null, name ? HS.raw(h('b', name)) : null);
      plate(null);
      if (name && HS.figure3d?.me) HS.figure3d.me().then((mine) => mine?.title && plateBox.isConnected && state.account?.name === name && plate(mine.title)).catch(() => {});
      const key = `${a?.id ?? ''}|${a?.skinUrl ?? ''}|${a?.skinVariant ?? ''}`;
      if (key === figureFor) return placeFigure();
      figureFor = key;
      stillFor = 0;
      stopFigure?.();
      stopFigure = null;
      clear(figureBox);
      figureBox.hidden = !a;
      placeFigure();
      if (!a) return;
      const at = HS.scene?.figure('graj');
      if (HS.figure3d?.mount) {
        const fig = await Promise.resolve(HS.figure3d.mount(figureBox, { yaw: at?.yaw ?? 0, pose: 'idle', drag: false, anchor: 'feet' })).catch(() => null);
        if (figureFor !== key || !figureBox.isConnected) return void fig?.stop?.();
        if (fig) return void (stopFigure = () => fig.stop?.());
      }
      // (without it: the player's skin on the standing figure of the emotes, else the flat picture of the skin)
      const skin = a.skinUrl ? { src: a.skinUrl, slim: a.skinVariant === 'SLIM' } : null;
      const size = Math.round((at?.h ?? 260) * 1.05);
      const still = await Promise.resolve(HS.emoteFigure?.still('nod', { skin, width: Math.round(size * 0.8), height: size, at: 0, tall: 0.95, over: 0.02 })).catch(() => null);
      if (figureFor !== key || !figureBox.isConnected) return;
      figureBox.append(still ?? HS.skinView(a.skinUrl, { slim: skin?.slim, height: size }));
      stillFor = still ? (at?.h ?? 260) : 0;
    }

    /* ── friends who are playing right now (from the list the launcher already has – nothing is asked for here) ── */
    /* ── „Wydarzenie” (views/event.js): what goes on on the website right now, and how far one is with it ── */
    const eventBox = h('div.home-event');
    const drawEvent = () => clear(eventBox, HS.eventUi?.plate() ?? null);
    const friendsBox = h('div.home-friends-box');
    function drawFriends() {
      const playing = HS.friendsUi.known().filter((f) => f.status === 'playing');
      if (!playing.length) return clear(friendsBox);
      const online = HS.friendsUi.known().filter((f) => f.status !== 'offline').length;
      return clear(
        friendsBox,
        h(
          'section.glass.home-friends',
          h('button.home-friends-head', { type: 'button', title: 'Otwórz Znajomych', onclick: () => HS.go('friends') }, h('h2', 'Znajomi w grze'), h('i.dot.on', { 'aria-hidden': 'true' }), h('span.home-friends-n', { title: `${online} online` }, String(playing.length))),
          h(
            'div.home-friends-list',
            playing.slice(0, 6).map((f) =>
              h(
                'div.home-friend',
                h('span.home-friend-head', HS.head({ name: f.name }, 36)),
                h('span.home-friend-txt', HS.raw(h('b.ellipsis', f.name || '?')), h('small.ellipsis', { title: HS.friendsUi.statusLine(f) }, HS.friendsUi.statusLine(f))),
                h('button.btn.sm.primary', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => HS.friendsUi.joinGame(f)) }, 'Dołącz'),
              ),
            ),
          ),
        ),
      );
    }

    /** One line of „Nowości”: what it is, what it says, what to do about it – `onClose` puts it away. */
    const note = (cls, ic, title, sub, actions = [], onClose = null) =>
      h(
        `div.note.${cls}`,
        h('span.note-ico', icon(ic)),
        h(
          'div.note-body',
          h('div.note-txt', h('b', title), sub ? h('small', sub) : null),
          actions.length ? h('div.note-acts', actions) : null,
        ),
        onClose ? h('button.note-close', { type: 'button', title: onClose.title ?? 'Zamknij', 'aria-label': onClose.label ?? onClose.title ?? 'Zamknij', onclick: onClose.run }, icon('close')) : null,
      );

    /* ── „Podsumowanie gry”: the session that just ended – until it is dismissed or the next game starts ── */
    const summaryBox = h('div');
    function drawSummary() {
      const s = state.settings.playSummary === false ? null : state.playSummary; // switched off in Ustawienia → no card
      if (!s) return clear(summaryBox);
      const i = state.instances.find((x) => x.id === s.instanceId);
      const shots = s.screenshots ?? { count: 0, shots: [] };
      const gallery = () => HS.openGallery(s.instanceId);
      const part = (label, value) => h('div.sum-stat', h('small', label), h('b', value));
      return clear(
        summaryBox,
        h(
          'div.note.summary-card',
          h('span.note-ico', i ? tile(i, 34) : icon('clock')),
          h(
            'div.note-body',
            h('div.note-txt', h('b', 'Podsumowanie gry'), HS.raw(h('small.sum-name.ellipsis', s.name))),
            h('div.sum-stats', part('Ta sesja', fmt.duration(s.playedMs)), part('Łącznie w tej instancji', fmt.duration(s.totalMs)), part('Zrzuty ekranu', shots.count ? fmt.num(shots.count) : 'brak')),
            shots.count
              ? h(
                  'div.sum-shots',
                  shots.shots.map((x) => h('button.sum-shot', { type: 'button', title: 'Otwórz w Galerii', 'aria-label': `Zrzut ekranu ${x.file} – otwórz Galerię`, onclick: gallery }, h('img', { src: x.url, alt: '', loading: 'lazy', decoding: 'async' }))),
                  shots.count > shots.shots.length ? h('button.sum-shot.more', { type: 'button', title: 'Zobacz wszystkie w Galerii', onclick: gallery }, `+${shots.count - shots.shots.length}`) : null,
                )
              : null,
            // Gentle: only where the FPS test can run and never has.
            s.suggestBenchmark ? h('div.sum-hint', h('span.grow', 'Ciekawi Cię, ile masz FPS w tej instancji? Test trwa pół minuty.'), h('button.btn.sm', { type: 'button', onclick: () => HS.openBenchmark(s.instanceId) }, 'Test FPS', icon('chevron-right'))) : null,
          ),
          h('button.note-close', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij podsumowanie gry', onclick: () => ((state.playSummary = null), drawSummary(), api.play.dismiss().catch(() => {})) }, icon('close')),
        ),
      );
    }

    /* ── Aktualności: the shop's news (or the list of newsUrl) – the built-in tips when there is none ── */
    function drawNews() {
      const feed = state.feed;
      if (!feed) return; // the launcher has not answered yet – the placeholders stay
      const own = feed.source === 'builtin'; // the launcher's own tips are translated; the shop's words are shown as they are
      const text = (el) => (own ? el : HS.raw(el));
      if (seenBase == null) seenBase = state.settings.newsSeenAt ?? feed.seenAt ?? 0;
      // (the very first time nothing is marked – everything would be)
      const fresh = (n) => feed.source === 'shop' && seenBase > 0 && typeof n.at === 'number' && n.at > seenBase;
      clear(
        newsList,
        feed.news.map((n) =>
          h(
            `div.news-item${n.url ? '.clickable' : ''}${n.pinned ? '.pinned' : ''}`,
            { onclick: n.url ? () => open(n.url) : null, style: n.url ? { cursor: 'pointer' } : null },
            h('div.bar'),
            h(
              'div.grow',
              h(
                'div.row.news-meta',
                n.pinned ? h('span.news-pin', { title: 'Przypięte', 'aria-label': 'Przypięte' }, icon('pin')) : null,
                n.tag ? text(HS.chip(n.tag, 'accent')) : null,
                n.date ? text(h('small.dim', n.date)) : null,
                fresh(n) ? h('span.news-new', { title: 'Nowe od Twojej ostatniej wizyty' }, h('i'), 'nowe') : null,
              ),
              text(h('h3', n.title)),
              n.body ? text(h('p', n.body)) : null,
            ),
            n.image && /^(https:\/\/|data:image\/)/.test(n.image) ? h('img.news-img', { src: n.image, alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => e.target.remove() }) : null,
          ),
        ),
      );
      // Shown: the next visit marks only what comes after this.
      if (feed.source === 'shop' && feed.news.some((n) => typeof n.at === 'number' && n.at > (state.settings.newsSeenAt ?? 0))) {
        api.news
          .seen()
          .then((at) => (state.settings.newsSeenAt = at))
          .catch(() => {});
      }
    }

    /* ── mod updates the background check found: one card that leads to the list ── */
    const updatesBox = h('div');
    function drawUpdates() {
      const u = state.updates;
      if (!u?.total || !u.instances?.length) return clear(updatesBox);
      const [first] = u.instances;
      const many = u.instances.length > 1;
      return clear(
        updatesBox,
        note(
          'update-line',
          'arrow-up',
          many ? `Aktualizacje modów: ${u.total} w ${u.instances.length} instancjach` : `Aktualizacje modów: ${first.count} w „${first.name}”`,
          null,
          many
            ? u.instances.slice(0, 3).map((x) => h('button.chip.accent', { type: 'button', title: `Zobacz aktualizacje w „${x.name}”`, onclick: () => HS.openUpdates(x.id) }, HS.raw(h('span.ellipsis', `${x.count} · ${x.name}`))))
            : [h('button.btn.sm', { type: 'button', onclick: () => HS.openUpdates(first.id) }, 'Zobacz listę', icon('chevron-right'))],
        ),
      );
    }

    /* ── the screenshot contest on the website: one line while it runs (or is about to), until it is closed ── */
    const contestBox = h('div');
    async function drawContest() {
      const c = await Promise.resolve().then(() => api.social.contest()).catch(() => null);
      if (!c || !c.id || state.settings.closedContest === c.id) return clear(contestBox);
      const day = fmt.day;
      const n = c.prize?.first ?? 0;
      const soon = c.state === 'upcoming' && c.start;
      // whole sentences (the dictionary translates them as they are)
      let sub = soon ? `Zgłoś swój zrzut z Galerii graczy – startuje ${day(c.start)}` : `Zgłoś swój zrzut z Galerii graczy – do ${day(c.ends)}`;
      if (n === 1) sub = soon ? `Zgłoś swój zrzut z Galerii graczy – startuje ${day(c.start)} · 1. miejsce: 1 dzień Hammer+` : `Zgłoś swój zrzut z Galerii graczy – do ${day(c.ends)} · 1. miejsce: 1 dzień Hammer+`;
      else if (n > 1) sub = soon ? `Zgłoś swój zrzut z Galerii graczy – startuje ${day(c.start)} · 1. miejsce: ${n} dni Hammer+` : `Zgłoś swój zrzut z Galerii graczy – do ${day(c.ends)} · 1. miejsce: ${n} dni Hammer+`;
      return clear(
        contestBox,
        note(
          'contest-line',
          'crown',
          HS.raw(h('span', `Konkurs: ${c.title}`)),
          sub,
          [h('button.btn.sm.primary', { type: 'button', onclick: () => open(c.url) }, 'Zobacz konkurs', icon('external')), h('button.btn.sm', { type: 'button', onclick: () => HS.go('gallery') }, icon('images'), 'Moje zrzuty')],
          { run: () => state.setSettings({ closedContest: c.id }).then(() => clear(contestBox), () => clear(contestBox)) },
        ),
      );
    }

    /* ── a newer Minecraft for the selected instance: the newest release Hammer Client supports ── */
    const newerBox = h('div');
    let newerAsked = '';
    async function drawNewer() {
      const i = state.instance;
      if (!i || i.pending) return clear(newerBox);
      const asked = (newerAsked = `${i.id}|${i.mcVersion}|${i.loader}|${i.newerDismissed ?? ''}`);
      const offer = await api.instances.newer(i.id).catch(() => null);
      if (asked !== newerAsked) return; // another instance was picked in the meantime
      if (!offer) return clear(newerBox);
      return clear(
        newerBox,
        note('newer-line', 'cube', `Nowy Minecraft ${offer.newest}`, `Twoja instancja ma ${offer.current}`, [h('button.btn.sm.primary', { type: 'button', onclick: () => moveToNewest(i, offer) }, `Przenieś na ${offer.newest}`)], {
          title: 'Nie teraz',
          run: () => api.instances.dismissNewer(i.id, offer.newest).then(() => clear(newerBox), () => clear(newerBox)),
        }),
      );
    }
    function moveToNewest(i, offer) {
      let backup = true;
      const m = HS.modal({
        title: `Minecraft ${offer.newest}`,
        icon: 'arrow-up',
        body: h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
          h('p.muted', `Instancja przejdzie z Minecrafta ${offer.current} na ${offer.newest}. Przy następnym „Graj” launcher pobierze nową wersję, podmieni Hammer Client i dopasuje mody – te, które nie mają jeszcze wersji na ${offer.newest}, wyłączy (nic nie usuwa).`),
          h('p.muted', 'Światy: nowa wersja gry zamienia świat przy pierwszym otwarciu – potem starsza wersja już go nie otworzy.'),
          h('div.row', { style: { gap: '10px', alignItems: 'center' } }, HS.toggle(true, (v) => (backup = v)), h('span', 'Najpierw zrób kopię zapasową światów (zalecane)')),
        ),
        foot: [
          h('button.btn.ghost', { onclick: () => m.close() }, 'Anuluj'),
          h('button.btn.primary', {
            onclick: async (e) => {
              e.currentTarget.disabled = true;
              m.close();
              try {
                const res = await api.instances.moveToNewest(i.id, { backup });
                HS.toast('ok', res.backups ? `Gotowe: instancja jest na Minecrafcie ${res.to}. Kopie światów: ${res.backups} (zakładka Światy → Kopie zapasowe).` : `Gotowe: instancja jest na Minecrafcie ${res.to}. Kliknij Graj.`, 9000);
              } catch (err) {
                HS.toast('err', err.message, 8000);
              }
            },
          }, `Przenieś na ${offer.newest}`),
        ],
      });
    }

    const info = state.info?.config ?? {};
    const loginCta = state.accounts.length
      ? null
      : h(
          'div.glass.login-cta',
          icon('microsoft'),
          h('div.grow', h('b', 'Zaloguj się kontem Microsoft'), h('div.muted', 'Potrzebujesz konta z kupionym Minecraftem: Java Edition. Hasło wpisujesz tylko na stronie Microsoftu.')),
          h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się'),
        );

    const links = [
      info.shopUrl && { icon: 'store', title: `Sklep ${info.brand ?? 'HammerShop'}`, sub: 'Pluginy, skrypty i wiele więcej', url: info.shopUrl },
      info.website && info.website !== info.shopUrl && { icon: 'globe', title: 'Strona', sub: new URL(info.website).host, url: info.website },
    ].filter(Boolean);
    const discordBox = h('div');
    const clientBox = h('div');
    function drawClient() {
      const i = state.instance;
      const on = HS.hammerClientOn(i);
      const range = HS.hammerClientRange();
      // No mod bundled in this build of the launcher → nothing to advertise.
      if (!range) return clear(clientBox);
      const version = state.info?.hammerClient?.version;
      const key = (k, what) => h('div.row', { style: { gap: '10px', fontSize: '12.5px' } }, h('kbd.kbd', k), h('span.muted', what));
      clear(
        clientBox,
        h(
          'section.card.client-card',
          h('div.card-head', icon('hammer'), h('h2.grow', 'Hammer Client w grze'), on ? HS.chip('Włączony', 'ok', 'check') : HS.chip(range, 'warn')),
          h('p.muted', { style: { fontSize: '12.5px', marginBottom: '10px' } }, on ? `Własne menu, panel modułów i HUD jak w Lunar Client – wszystko po polsku. Działa na ${range}${version ? ` (wersja ${version})` : ''}.` : `Menu i HUD w grze działają w instancjach Fabric i Quilt na ${range}.`),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '7px', marginBottom: '12px' } }, key('Prawy Shift', 'panel modułów i edytor HUD'), key('C', 'przybliżenie (zoom)'), key('Esc', 'Hammer Mody i Discord w menu pauzy')),
          h('div.perks', ['FPS i CPS', 'Klawisze', 'Pancerz', 'Efekty', 'Koordynaty', 'Zegar'].map((x) => HS.chip(x))),
          !on && i ? h('button.btn.sm', { style: { marginTop: '10px' }, onclick: () => HS.editInstance(i) }, icon('pen'), 'Ustaw instancję') : null,
        ),
      );
    }
    drawClient();
    const shopBox = h('div');
    // Polecane serwery: a compact list – only when the shop has one.
    const featured = HS.inviteUi.featuredStrip();
    // A new version of the launcher: found, downloading, ready to install (or, where it cannot update itself, where to get it).
    const selfUpdate = HS.updateUi.homeCard();
    // A world open to friends right now (e4mc): its address and the invitation link.
    const lanCard = HS.lanUi.homeCard();
    HS.updateUi.whatsNew(); // right after an update: „Co nowego” in a window, once

    /* ── the card on the right: three tabs, folded to its head with one click (remembered: settings homeFolded) ── */
    let tab = HS.remember('home.tab') ?? 'news';
    let folded = state.settings.homeFolded === true;
    const notes = h('div.home-notes', selfUpdate.el, lanCard.el, newerBox, summaryBox, updatesBox, contestBox);
    const panes = {
      news: h('div.board-pane', notes, h('h3.board-head', 'Aktualności'), newsList),
      servers: h('div.board-pane', info.server?.address ? h('section.server-card', h('h3.board-head', info.server.name || 'Serwer'), serverBody) : null, featured.el, h('button.btn.sm.board-all', { type: 'button', onclick: () => HS.go('servers') }, 'Twoje serwery', icon('chevron-right'))),
      more: h('div.board-pane', clientBox, discordBox, links.length ? h('div.links', links.map((l) => h('button.link-card', { onclick: () => open(l.url) }, icon(l.icon), h('b', l.title), h('small', l.sub)))) : null, shopBox),
    };
    const boardHead = h('div.board-top');
    const boardBody = h('div.board-body.scroll');
    const board = h('section.glass.home-board', { 'aria-label': 'Nowości i serwery' }, boardHead, boardBody);
    function drawBoard() {
      board.classList.toggle('folded', folded);
      const waiting = [...notes.children].filter((el) => el.childNodes.length).length;
      clear(
        boardHead,
        h(
          'div.board-tabs',
          { role: 'tablist' },
          BOARD.map(([id, ic, label]) =>
            h(
              `button.board-tab${!folded && tab === id ? '.on' : ''}`,
              { type: 'button', role: 'tab', 'aria-selected': String(!folded && tab === id), dataset: { board: id }, onclick: () => ((tab = HS.remember('home.tab', id)), folded && fold(false), drawBoard()) },
              HS.line(ic),
              h('span', label),
              id === 'news' && waiting ? h('span.nav-badge', String(waiting)) : null,
            ),
          ),
        ),
        h('button.board-fold', { type: 'button', title: folded ? 'Rozwiń' : 'Zwiń', 'aria-label': folded ? 'Rozwiń' : 'Zwiń', 'aria-expanded': String(!folded), onclick: () => (fold(!folded), drawBoard()) }, HS.line('down')),
      );
      if (boardBody.firstElementChild !== panes[tab]) {
        clear(boardBody, panes[tab]);
        boardBody.scrollTop = 0;
      }
    }
    const fold = (v) => {
      folded = v;
      state.settings.homeFolded = v;
      api.settings.set({ homeFolded: v }).catch(() => {}); // (quietly: nothing on the page depends on it)
    };
    // (a note came or went: the number on „Nowości” follows)
    const notesWatch = new MutationObserver(() => drawBoard());
    for (const el of notes.children) notesWatch.observe(el, { childList: true });

    clear(
      root,
      h(
        'div.page.stage-page.home',
        figureBox,
        plateBox,
        eventBox,
        h('div.home-side', friendsBox, board),
        loginCta,
        h('div.dock.glass.play-bar', { role: 'group', 'aria-label': 'Graj' }, pickBox, h('i.dock-sep', { 'aria-hidden': 'true' }), midBox, actBox),
      ),
    );
    drawBoard();

    HS.community.discord().then((d) => d && clear(discordBox, HS.discordCard(d)));
    HS.community.shop().then((shop) => {
      if (!shop?.products?.length) return;
      clear(
        shopBox,
        h(
          'section.card.shop-strip',
          h('div.card-head', icon('store'), h('h2.grow', `Nowości w sklepie ${info.brand ?? 'HammerShop'}`), shop.url ? h('button.btn.sm', { onclick: () => open(shop.url) }, 'Cały sklep', icon('external')) : null),
          h(
            'div.shop-grid',
            shop.products.map((p) =>
              h(
                'button.product',
                { onclick: () => open(shop.url), title: p.description || p.name, 'data-no-i18n': 'attrs' }, // the shop's own words
                h('div.img', p.image ? h('img', { src: p.image, alt: '', loading: 'lazy' }) : icon('box')),
                h('div.txt', p.category ? HS.raw(h('small', { style: { color: 'var(--accent2)', fontWeight: 700 } }, p.category)) : null, HS.raw(h('b.ellipsis', p.name)), p.description ? HS.raw(h('small', p.description)) : null, h('div.price', h('span', HS.money(p.price, shop.currency)), p.instant ? HS.chip('Od ręki', 'ok', 'bolt') : null)),
              ),
            ),
          ),
        ),
      );
    });

    drawPlay();
    drawRecent();
    drawSeason();
    drawEvent();
    drawFigure();
    drawFriends();
    HS.friendsUi.refresh(); // (the card draws itself when the list comes – bus 'friends')
    drawSummary();
    drawUpdates();
    drawNewer();
    drawContest();
    drawNews();

    async function ping() {
      if (!info.server?.address) return;
      try {
        const s = await api.server.ping(info.server.address);
        clear(
          serverBody,
          h('div.status', h(`span.dot.${s.online ? 'on' : 'off'}`), h('b', s.online ? 'Online' : 'Offline'), s.online && s.latency != null ? h('span.dim', `${s.latency} ms`) : null, h('span.grow'), HS.raw(h('code.dim', info.server.address))),
          s.online
            ? h(
                'div.row',
                { style: { alignItems: 'flex-end' } },
                h('div.grow', h('div.stat-big', `${fmt.num(s.players?.online)}`, h('span.dim', { style: { fontSize: '15px', fontWeight: 700 } }, ` / ${fmt.num(s.players?.max)}`)), h('div.dim', fmt.plural(s.players?.online ?? 0, 'gracz online', 'graczy online', 'graczy online'))),
                state.instance ? h('button.btn.primary.sm', { onclick: () => HS.play(state.instance.id, { join: true }) }, icon('play'), 'Dołącz') : null,
              )
            : h('p.muted', 'Serwer jest teraz niedostępny.'),
        );
      } catch {
        clear(serverBody, h('div.status', h('span.dot.off'), h('b', 'Offline')));
      }
    }
    ping();
    const timer = setInterval(ping, 60000);

    const offs = [HS.scene?.onResize(placeFigure) ?? (() => {}), bus.on('settings', drawFigure), bus.on('looks', drawFigure), bus.calm('season', drawSeason), bus.calm('instances', drawClient), bus.on('settings', drawClient), bus.calm('instances', drawPlay), bus.on('settings', drawPlay), bus.calm('game', drawPlay), bus.on('progress', (p) => p?.instanceId === state.instance?.id && drawProgress()), bus.on('accounts', () => HS.go('home')), bus.on('summary', (fresh) => (drawSummary(), fresh && tab !== 'news' && ((tab = HS.remember('home.tab', 'news')), drawBoard()))), // (a game just ended: its summary is what one comes back for)
       bus.calm('instances', drawSummary), bus.calm('updates', drawUpdates), bus.calm('instances', drawUpdates), bus.calm('instances', drawNewer), bus.on('settings', drawNewer), bus.calm('feed', drawNews), bus.calm('lan', drawPlay), bus.calm('instances', drawRecent), bus.on('settings', drawRecent), bus.calm('game', drawRecent), bus.calm('friends', drawFriends), bus.calm('event', drawEvent)];
    return () => {
      clearInterval(timer);
      featured.stop();
      selfUpdate.stop();
      lanCard.stop();
      notesWatch.disconnect();
      stopSeason?.();
      stopFigure?.();
      offs.forEach((f) => f());
    };
  }

  HS.views.home = { title: 'Graj', icon: 'home', render };
})();
