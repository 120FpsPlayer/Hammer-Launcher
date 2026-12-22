'use strict';
/* Graj – start screen: big PLAY button, instance picker, install progress, news, server status – and, when there is
   something to say, a new version of the launcher, the summary of the last game session and the mod updates found
   in the background. Aktualności come from the shop (pinned items, tags, dates, a „nowe” mark) or are the built-in tips.
   The order, top to bottom – what is needed first comes first: GRAJ (and what the game does right now) → what needs
   the player's eye (an update, the summary of the last game, mod updates…) → „Wróć do gry” (the instances played
   last) → friends who are playing → Polecane serwery → Aktualności and the rest. */

(() => {
  const { api, h, clear, icon, fmt, LOADERS, tile, bus, state, open } = HS;

  function instanceLine(i) {
    if (!i) return 'Brak instancji';
    return `Minecraft ${i.mcVersion}${i.loader !== 'vanilla' ? ` · ${LOADERS[i.loader]?.name ?? i.loader}` : ''}`;
  }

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
      { icon: 'plus', label: 'Nowa instancja…', onClick: () => HS.editInstance() },
    ]);
  }

  // „nowe”: items newer than what the start screen showed the last time. The mark stays for the whole visit –
  // it is measured against the time remembered when the screen was opened, and that is forgotten on leaving it.
  let seenBase = null;
  bus.on('view', (id) => {
    if (id !== 'home') seenBase = null;
  });

  function render(root) {
    const playArea = h('div');
    const progressArea = h('div');
    const newsList = h('div.news', [1, 2, 3].map(() => h('div.skeleton', { style: { height: '72px' } })));
    const serverBody = h('div', h('div.skeleton', { style: { height: '90px' } }));
    const statsBody = h('div');

    function drawPlay() {
      const i = state.instance;
      const run = i ? state.running.get(i.id) : null;
      const btn = h(
        'button.play-btn',
        {
          disabled: !i,
          onclick: () => (run === 'running' || run === 'starting' ? HS.stop(i.id) : HS.play(i.id)),
        },
        run === 'running' || run === 'starting'
          ? [icon('stop'), 'ZATRZYMAJ']
          : run === 'preparing'
            ? [h('span.spinner'), 'PRZYGOTOWANIE']
            : i?.pending
              ? [h('span.spinner'), i.pending === 'copy' ? 'KOPIOWANIE' : 'INSTALOWANIE']
              : [icon('play'), 'GRAJ'],
      );
      if (run === 'running' || run === 'starting') btn.classList.add('running');
      // (an instance still being copied or installed cannot be started yet – the launcher would refuse it too)
      if (run === 'preparing' || (!run && i?.pending)) btn.disabled = true;
      clear(
        playArea,
        h(
          'div.play-bar',
          h('button.instance-pick', { onclick: (e) => pickInstance(e.currentTarget), title: 'Zmień instancję' }, i ? tile(i, 40) : null, h('div', i ? HS.raw(h('b', i.name)) : h('b', 'Brak instancji'), h('small', i ? instanceLine(i) : 'Utwórz pierwszą instancję, aby zagrać.')), icon('chevron-down')),
          btn,
          i && !i.pending ? HS.lanUi.button(i) : null, // „Graj ze znajomymi” – a world for friends through e4mc (views/lan.js)
        ),
      );
      drawProgress();
      drawStats();
    }

    /** The line under the play bar: what is downloading, or that the game runs. Only this part follows the download's progress. */
    function drawProgress() {
      const i = state.instance;
      const run = i ? state.running.get(i.id) : null;
      const prog = i ? state.progress.get(i.id) : null;
      if (prog && run === 'preparing') {
        const pct = prog.percent;
        clear(
          progressArea,
          h(
            'div.play-progress',
            h('div.label', h('b', prog.label ?? 'Przygotowanie…'), h('span', pct == null ? '' : `${pct}%`)),
            h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })),
          ),
        );
      } else if (run === 'starting') {
        clear(progressArea, h('div.play-progress', h('div.label', h('b', 'Uruchamianie gry…'), h('span', 'okno Minecrafta zaraz się pojawi')), h('div.progress.indeterminate', h('i'))));
      } else if (!run && i?.pending) {
        clear(progressArea, h('div.play-progress', h('div.label', h('b', i.pending === 'copy' ? 'Launcher kopiuje tę instancję…' : 'Launcher instaluje tę paczkę modów…'), h('span', 'GRAJ zadziała, gdy skończy')), h('div.progress.indeterminate', h('i'))));
      } else if (run === 'running') {
        // An FPS test (Optymalizacja → Test FPS): the game measures and closes by itself.
        const test = state.benchmarks.has(i.id);
        clear(progressArea, h('div.play-progress', h('div.label', h('b.ok', 'Gra działa'), h('span', test ? 'Trwa test FPS – gra zamknie się sama' : 'miłej gry!'))));
      } else clear(progressArea);
    }

    function drawStats() {
      const i = state.instance;
      if (!i) return clear(statsBody, HS.empty('cube', 'Brak instancji', 'Utwórz pierwszą instancję, aby zagrać.'));
      clear(
        statsBody,
        h('div.row', { style: { marginBottom: '14px' } }, tile(i, 46), h('div.grow', HS.raw(h('h3.ellipsis', i.name)), h('div.dim', instanceLine(i)))),
        h(
          'div.grid.g2',
          { style: { gap: '10px' } },
          stat('clock', 'Czas gry', fmt.duration(i.playTimeMs)),
          stat('signal', 'Ostatnio', fmt.ago(i.lastPlayed)),
          stat('bolt', 'Optymalizacja', i.optimized && i.loader !== 'vanilla' ? 'włączona' : 'wyłączona'),
          stat('memory', 'Pamięć RAM', i.memoryMb ? fmt.mb(i.memoryMb) : state.settings.memoryMb ? fmt.mb(state.settings.memoryMb) : 'automatycznie'),
        ),
      );
    }
    const stat = (ic, label, value) => h('div.row', { style: { gap: '10px', padding: '10px', borderRadius: '10px', background: 'var(--bg2)', border: '1px solid var(--line)' } }, h('span', { style: { color: 'var(--accent)', display: 'grid' } }, icon(ic)), h('div', h('small.dim', { style: { display: 'block', fontSize: '11px' } }, label), h('b', { style: { fontSize: '13px' } }, value)));

    /* ── „Wróć do gry”: the instances played last – one click plays, another opens the instance's own page ── */
    const recentBox = h('div');
    function drawRecent() {
      // (one instance: the banner above is all of it)
      const list = [...state.instances].filter((i) => !i.pending).sort((a, b) => new Date(b.lastPlayed ?? 0) - new Date(a.lastPlayed ?? 0)).slice(0, 4);
      if (state.instances.length < 2 || !list.length) return clear(recentBox);
      clear(
        recentBox,
        h(
          'section.card.home-recent',
          h('div.card-head', icon('history'), h('h2.grow', 'Wróć do gry'), h('button.btn.sm', { type: 'button', onclick: () => HS.go('instances') }, `Wszystkie (${state.instances.length})`, icon('chevron-right'))),
          h(
            'div.recent-grid',
            list.map((i) => {
              const run = state.running.get(i.id);
              const live = run === 'running' || run === 'starting';
              return h(
                `div.recent${i.id === state.instance?.id ? '.selected' : ''}${live ? '.live' : ''}`,
                h(
                  'button.recent-main',
                  { type: 'button', title: 'Otwórz stronę instancji – mody, światy, konsola', onclick: () => HS.instanceUi.open(i.id) },
                  tile(i, 38),
                  h('span.recent-txt', HS.raw(h('b.ellipsis', i.name)), h('small.ellipsis', live ? 'W grze' : run === 'preparing' ? 'Pobieranie' : i.lastPlayed ? `${i.mcVersion} · ${fmt.ago(i.lastPlayed)}` : `${i.mcVersion} · jeszcze nie grano`)),
                ),
                live
                  ? h('button.btn.sm.icon.danger', { type: 'button', title: 'Zatrzymaj grę', 'aria-label': 'Zatrzymaj grę', onclick: () => HS.stop(i.id) }, icon('stop'))
                  : h('button.btn.sm.icon.primary', { type: 'button', disabled: Boolean(run), title: 'Graj', 'aria-label': 'Graj', onclick: () => HS.play(i.id) }, icon('play')),
              );
            }),
          ),
        ),
      );
    }

    /* ── friends who are playing right now (from the list the launcher already has – nothing is asked for here) ── */
    const friendsBox = h('div');
    function drawFriends() {
      const playing = HS.friendsUi.known().filter((f) => f.status === 'playing');
      if (!playing.length) return clear(friendsBox);
      const online = HS.friendsUi.known().filter((f) => f.status !== 'offline').length;
      clear(
        friendsBox,
        h(
          'section.card.home-friends',
          h('div.card-head', icon('users'), h('h2.grow', 'Znajomi w grze'), h('span.dim.home-friends-n', `${online} online`), h('button.btn.sm', { type: 'button', onclick: () => HS.go('friends') }, 'Znajomi', icon('chevron-right'))),
          h(
            'div.home-friends-list',
            playing.slice(0, 6).map((f) =>
              h(
                'div.home-friend',
                h('span.home-friend-head', HS.head({ name: f.name }, 34), h('i.fdot.playing', { 'aria-hidden': 'true' })),
                h('span.home-friend-txt', HS.raw(h('b.ellipsis', f.name || '?')), h('small.ellipsis', { title: HS.friendsUi.statusLine(f) }, HS.friendsUi.statusLine(f))),
                h('button.btn.sm.primary', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => HS.friendsUi.joinGame(f)) }, icon('play'), 'Dołącz'),
              ),
            ),
          ),
        ),
      );
    }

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
          'section.card.summary-card',
          h(
            'div.card-head',
            icon('clock'),
            h('h2.grow', 'Podsumowanie gry'),
            h('button.btn.ghost.sm.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij podsumowanie gry', onclick: () => ((state.playSummary = null), drawSummary(), api.play.dismiss().catch(() => {})) }, icon('close')),
          ),
          h(
            'div.sum-top',
            i ? tile(i, 44) : null,
            h('div.grow', HS.raw(h('h3.ellipsis', s.name)), h('div.dim', `Sesja zakończona ${fmt.ago(s.endedAt)}`)),
            h('div.sum-stats', part('Ta sesja', fmt.duration(s.playedMs)), part('Łącznie w tej instancji', fmt.duration(s.totalMs)), part('Zrzuty ekranu', shots.count ? fmt.num(shots.count) : 'brak')),
          ),
          shots.count
            ? h(
                'div.sum-shots',
                shots.shots.map((x) => h('button.sum-shot', { type: 'button', title: 'Otwórz w Galerii', 'aria-label': `Zrzut ekranu ${x.file} – otwórz Galerię`, onclick: gallery }, h('img', { src: x.url, alt: '', loading: 'lazy', decoding: 'async' }))),
                shots.count > shots.shots.length ? h('button.sum-shot.more', { type: 'button', title: 'Zobacz wszystkie w Galerii', onclick: gallery }, `+${shots.count - shots.shots.length}`) : null,
                h('button.btn.ghost.sm', { type: 'button', onclick: gallery }, 'Galeria', icon('chevron-right')),
              )
            : null,
          // Gentle: only where the FPS test can run and never has.
          s.suggestBenchmark ? h('div.sum-hint', icon('heartbeat'), h('span.grow', 'Ciekawi Cię, ile masz FPS w tej instancji? Test trwa pół minuty.'), h('button.btn.sm', { type: 'button', onclick: () => HS.openBenchmark(s.instanceId) }, 'Test FPS', icon('chevron-right'))) : null,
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
        h(
          'section.card.update-line',
          icon('arrow-up'),
          h('b.grow.ellipsis', many ? `Aktualizacje modów: ${u.total} w ${u.instances.length} instancjach` : `Aktualizacje modów: ${first.count} w „${first.name}”`),
          many
            ? u.instances.slice(0, 3).map((x) => h('button.chip.accent', { type: 'button', title: `Zobacz aktualizacje w „${x.name}”`, onclick: () => HS.openUpdates(x.id) }, HS.raw(h('span.ellipsis', `${x.count} · ${x.name}`))))
            : h('button.btn.sm', { type: 'button', onclick: () => HS.openUpdates(first.id) }, 'Zobacz listę', icon('chevron-right')),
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
        h(
          'section.card.contest-line',
          icon('crown'),
          h('div.grow', HS.raw(h('b.ellipsis', `Konkurs: ${c.title}`)), h('small.ellipsis', sub)),
          h('button.btn.sm', { type: 'button', onclick: () => HS.go('gallery') }, icon('images'), 'Moje zrzuty'),
          h('button.btn.sm.primary', { type: 'button', onclick: () => open(c.url) }, 'Zobacz konkurs', icon('external')),
          h('button.btn.ghost.sm.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: () => state.setSettings({ closedContest: c.id }).then(() => clear(contestBox), () => clear(contestBox)) }, icon('close')),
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
        h(
          'section.card.newer-line',
          icon('arrow-up'),
          h('b.grow.ellipsis', `Nowy Minecraft ${offer.newest} – Twoja instancja ma ${offer.current}`),
          h('button.btn.sm.primary', { type: 'button', onclick: () => moveToNewest(i, offer) }, `Przenieś na ${offer.newest}`),
          h('button.btn.ghost.sm.icon', { type: 'button', title: 'Nie teraz', 'aria-label': 'Nie teraz', onclick: () => api.instances.dismissNewer(i.id, offer.newest).then(() => clear(newerBox), () => clear(newerBox)) }, icon('close')),
        ),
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
                HS.toast('error', err.message);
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
          'div.login-cta',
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
    // Polecane serwery: a compact strip under the two columns – only when the shop has a list.
    const featured = HS.inviteUi.featuredStrip();
    // A new version of the launcher: found, downloading, ready to install (or, where it cannot update itself, where to get it).
    const selfUpdate = HS.updateUi.homeCard();
    // A world open to friends right now (e4mc): its address and the invitation link.
    const lanCard = HS.lanUi.homeCard();
    HS.updateUi.whatsNew(); // right after an update: „Co nowego” in a window, once
    const hero = h(
      'section.hero',
      HS.fxLayer(), // the animated background picked in Ustawienia → Wygląd (Hammer+); empty for the classic look
      h('canvas.embers', { 'aria-hidden': 'true' }),
      h('div.grid-bg'),
      h('div.aura', { 'aria-hidden': 'true' }),
      h('img.mark', { src: 'assets/hammer-mark.png', alt: '' }),
      h('div.eyebrow', icon('hammer'), 'Hammer Launcher', HS.betaPill()),
      h('h1', 'Minecraft, który ', h('span', 'po prostu działa'), '.'),
      h('p', 'Więcej FPS, mody w jednym kliknięciu i zero kombinowania z Javą. Wybierz instancję i graj.'),
      playArea,
      progressArea,
      h('div.edge', { 'aria-hidden': 'true' }),
    );

    clear(
      root,
      h(
        'div.page',
        loginCta,
        hero,
        h('div.home-notes', selfUpdate.el, lanCard.el, newerBox, summaryBox, updatesBox, contestBox),
        h('div.home-now', recentBox, friendsBox),
        featured.el,
        h(
          'div.home-grid',
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
            h('section.card', h('div.card-head', icon('book'), h('h2', 'Aktualności')), newsList),
            h('section.card', h('div.card-head', icon('cube'), h('h2.grow', 'Wybrana instancja'), h('button.btn.sm.home-open', { type: 'button', title: 'Otwórz stronę instancji – mody, światy, konsola', onclick: () => HS.instanceUi.open(state.instance?.id) }, 'Otwórz', icon('chevron-right'))), statsBody),
          ),
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
            discordBox,
            clientBox,
            info.server?.address ? h('section.card.server-card', h('div.card-head', icon('server'), h('h2', info.server.name || 'Serwer')), serverBody) : null,
            links.length ? h('div.links', { style: { gridTemplateColumns: `repeat(${links.length}, minmax(0,1fr))`, marginTop: 0 } }, links.map((l) => h('button.link-card', { onclick: () => open(l.url) }, icon(l.icon), h('b', l.title), h('small', l.sub)))) : null,
          ),
        ),
        shopBox,
      ),
    );
    const stopEmbers = HS.embers(hero.querySelector('canvas'));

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

    const offs = [bus.on('instances', drawClient), bus.on('settings', drawClient), bus.on('instances', drawPlay), bus.on('settings', drawPlay), bus.on('game', drawPlay), bus.on('progress', (p) => p?.instanceId === state.instance?.id && drawProgress()), bus.on('accounts', () => HS.go('home')), bus.on('summary', drawSummary), bus.on('instances', drawSummary), bus.on('updates', drawUpdates), bus.on('instances', drawUpdates), bus.on('instances', drawNewer), bus.on('settings', drawNewer), bus.on('feed', drawNews), bus.on('lan', drawPlay), bus.on('instances', drawRecent), bus.on('settings', drawRecent), bus.on('game', drawRecent), bus.on('friends', drawFriends)];
    return () => {
      clearInterval(timer);
      featured.stop();
      selfUpdate.stop();
      lanCard.stop();
      stopEmbers();
      offs.forEach((f) => f());
    };
  }

  HS.views.home = { title: 'Graj', icon: 'home', render };
})();
