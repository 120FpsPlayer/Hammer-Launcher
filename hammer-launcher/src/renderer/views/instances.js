'use strict';
/* Instancje – separate game setups (version + loader + mods), with an editor for creating and changing them. */

(() => {
  const { api, h, clear, icon, fmt, LOADERS, TILES, tile, bus, state, attempt } = HS;

  /** Create (no instance) or edit an instance. */
  function editInstance(instance = null) {
    const isNew = !instance;
    const data = {
      name: instance?.name ?? '',
      icon: instance?.icon ?? 'hammer',
      mcVersion: instance?.mcVersion ?? null,
      loader: instance?.loader ?? 'fabric',
      loaderVersion: instance?.loaderVersion ?? null,
      optimized: instance?.optimized ?? true,
      memoryMb: instance?.memoryMb ?? null,
      jvmPreset: instance?.jvmPreset ?? null,
      customJvmArgs: instance?.customJvmArgs ?? '',
      javaPath: instance?.javaPath ?? '',
      autoJoinServer: instance?.autoJoinServer ?? false,
      hammerClient: instance?.hammerClient ?? true,
    };
    let snapshots = state.settings.showSnapshots;

    const nameInput = h('input.input', { value: data.name, maxLength: 48, placeholder: 'np. Survival z przyjaciółmi', oninput: (e) => (data.name = e.target.value) });
    const iconPick = h('div.icon-pick');
    const drawIcons = () =>
      clear(
        iconPick,
        Object.keys(TILES).map((k) =>
          h(
            `button${data.icon === k ? '.on' : ''}`,
            {
              type: 'button',
              title: k,
              onclick: () => {
                data.icon = k;
                drawIcons();
              },
            },
            tile({ icon: k }, 34),
          ),
        ),
      );
    drawIcons();

    const versionSel = h('select.select', { disabled: true }, h('option', 'Wczytywanie wersji…'));
    const loaderVerSel = h('select.select', { disabled: true }, h('option', 'Najnowsza zalecana'));
    const loaderHint = h('div.hint', LOADERS[data.loader].hint);
    const optRow = h('div');

    // Lists come from the network and may arrive out of order (a slow Forge answer after Fabric's): only the
    // answer to the latest question is shown – an older one would put another loader's versions under this one.
    let versionRound = 0;
    let loaderRound = 0;

    /** 1.8.9 is older than 1.14 – compared number by number; a year version (26.x) is never older. */
    const olderGame = (mc, than) => {
      const a = String(mc).split(/[.-]/).map(Number);
      const b = String(than).split('.').map(Number);
      for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
      return false;
    };

    async function loadVersions() {
      const mine = ++versionRound;
      versionSel.disabled = true;
      try {
        const list = await api.versions.minecraft({ snapshots });
        if (mine !== versionRound) return;
        // New instances start on the newest version Hammer Client supports (custom menu and HUD), else the newest one.
        const hc = [...HS.hammerClientVersions()].reverse().find((id) => list.some((v) => v.id === id));
        if (!data.mcVersion) data.mcVersion = hc ?? list[0]?.id;
        clear(
          versionSel,
          list.map((v) => h('option', { value: v.id, selected: v.id === data.mcVersion }, v.type === 'snapshot' ? `${v.id} (snapshot)` : v.id)),
        );
        if (data.mcVersion && !list.some((v) => v.id === data.mcVersion)) versionSel.prepend(h('option', { value: data.mcVersion, selected: true }, data.mcVersion));
        versionSel.disabled = false;
        loadLoaderVersions();
      } catch (err) {
        if (mine !== versionRound) return;
        clear(versionSel, h('option', 'Brak połączenia – nie można pobrać listy wersji'));
        HS.toast('err', err.message);
      }
    }
    versionSel.onchange = () => {
      data.mcVersion = versionSel.value;
      data.loaderVersion = null;
      loadLoaderVersions();
      drawOpt();
    };

    async function loadLoaderVersions() {
      const mine = ++loaderRound;
      loaderHint.textContent = LOADERS[data.loader].hint;
      drawOpt();
      if (data.loader === 'vanilla') {
        clear(loaderVerSel, h('option', '—'));
        loaderVerSel.disabled = true;
        return;
      }
      loaderVerSel.disabled = true;
      clear(loaderVerSel, h('option', 'Wczytywanie…'));
      try {
        const list = await api.versions.loaders(data.loader, data.mcVersion);
        if (mine !== loaderRound) return;
        if (!list.length) {
          const { name, since } = LOADERS[data.loader];
          clear(loaderVerSel, h('option', `${name} nie wspiera tej wersji`));
          loaderHint.innerHTML = '';
          // An old game (1.8.9, 1.12.2…) is not „not yet” – Fabric starts at 1.14, NeoForge at 1.20.1; Forge has them.
          loaderHint.append(h('span.warn', since && olderGame(data.mcVersion, since) ? `${name} działa od Minecrafta ${since}. Na ${data.mcVersion} wybierz Forge albo Vanilla.` : `${name} nie ma jeszcze wersji dla Minecrafta ${data.mcVersion}. Wybierz inny loader lub wersję gry.`));
          return;
        }
        const shown = list.slice(0, 80);
        // The instance's own version when it is not among the newest ones (an older build a modpack asked for): it
        // stays on the list, selected – else the field would say „Najnowsza zalecana” about a pinned version.
        const pinned = data.loaderVersion && !shown.some((v) => v.version === data.loaderVersion) ? h('option', { value: data.loaderVersion, selected: true }, data.loaderVersion) : null;
        clear(
          loaderVerSel,
          h('option', { value: '' }, 'Najnowsza zalecana'),
          pinned,
          shown.map((v) => h('option', { value: v.version, selected: v.version === data.loaderVersion }, `${v.version}${v.recommended ? ' – zalecana' : v.stable === false ? ' – beta' : ''}`)),
        );
        loaderVerSel.disabled = false;
      } catch (err) {
        if (mine !== loaderRound) return;
        clear(loaderVerSel, h('option', 'Nie udało się pobrać wersji loadera'));
      }
    }
    loaderVerSel.onchange = () => (data.loaderVersion = loaderVerSel.value || null);

    const loaderSeg = HS.seg(
      Object.entries(LOADERS).map(([value, l]) => ({ value, label: l.name })),
      data.loader,
      (v) => {
        data.loader = v;
        data.loaderVersion = null;
        loadLoaderVersions();
      },
    );

    const optBox = { padding: '12px 14px', borderRadius: '10px', background: 'rgba(var(--glow),.07)', border: '1px solid rgba(var(--glow),.22)' };
    function drawOpt() {
      const hcOk = HS.hammerClientFits(data.mcVersion, data.loader);
      const hcRange = HS.hammerClientRange();
      clear(
        optRow,
        h(
          'div.form',
          { style: { gap: '10px' } },
          data.loader === 'vanilla'
            ? h('div.hint', 'Mody wydajnościowe wymagają loadera (np. Fabric). W Vanilli launcher nadal dobierze RAM i flagi Javy.')
            : h('div.row', { style: optBox }, icon('bolt'), h('div.grow', h('b', 'Optymalizacja Hammer'), h('div.hint', 'Przy pierwszym uruchomieniu doda Sodium, Lithium, FerriteCore i inne mody na więcej FPS.')), HS.toggle(data.optimized, (v) => (data.optimized = v))),
          hcOk
            ? h('div.row', { style: optBox }, icon('hammer'), h('div.grow', h('b', 'Hammer Client – menu w grze'), h('div.hint', 'Własne menu główne, panel modułów (prawy Shift), HUD: FPS, CPS, klawisze, pancerz… i zoom pod C.')), HS.toggle(data.hammerClient, (v) => (data.hammerClient = v)))
            : hcRange
              ? h('div.hint', h('span', { style: { color: 'var(--accent2)' } }, 'Hammer Client'), ` (menu i HUD w grze, jak Lunar) działa z Fabric i Quilt na ${hcRange}.`)
              : null,
        ),
      );
    }

    const advanced = isNew
      ? null
      : h(
          'details',
          { style: { borderTop: '1px solid var(--line)', paddingTop: '14px' } },
          h('summary', { style: { cursor: 'pointer', fontWeight: 700, color: 'var(--muted)' } }, 'Zaawansowane (Java, pamięć, serwer)'),
          h(
            'div.form',
            { style: { marginTop: '14px' } },
            h(
              'div.two',
              HS.field('Pamięć RAM (MB)', h('input.input', { type: 'number', min: 1024, max: 65536, step: 512, value: data.memoryMb ?? '', placeholder: 'Jak w ustawieniach', oninput: (e) => (data.memoryMb = e.target.value ? Number(e.target.value) : null) }), 'Puste = ustawienie globalne / automatycznie.'),
              HS.field(
                'Flagi Javy',
                HS.select(
                  [
                    { value: '', label: 'Jak w ustawieniach' },
                    { value: 'recommended', label: 'Zalecane (G1GC)' },
                    { value: 'zgc', label: 'ZGC – mniej przycięć (Java 21+)' },
                    { value: 'vanilla', label: 'Domyślne Mojang' },
                    { value: 'custom', label: 'Własne' },
                  ],
                  data.jvmPreset ?? '',
                  (v) => (data.jvmPreset = v || null),
                ),
              ),
            ),
            HS.field('Własne argumenty Javy', h('textarea.input', { rows: 2, value: data.customJvmArgs, placeholder: '-XX:+UseLargePages', oninput: (e) => (data.customJvmArgs = e.target.value) }), 'Dodawane przy flagach „Własne”. -Xmx/-Xms ustawiasz suwakiem RAM.'),
            HS.field('Własna Java (ścieżka do java/javaw)', h('input.input', { value: data.javaPath, placeholder: 'Puste = launcher sam pobierze właściwą Javę', oninput: (e) => (data.javaPath = e.target.value) })),
            state.info?.config?.server?.address
              ? h('div.row', h('div.grow', h('b', 'Wejdź od razu na serwer'), h('div.hint', `Po uruchomieniu gra połączy się z ${state.info.config.server.address}.`)), HS.toggle(data.autoJoinServer, (v) => (data.autoJoinServer = v)))
              : null,
          ),
        );

    const snapToggle = h('label.row', { style: { gap: '8px', fontSize: '12px', color: 'var(--dim)', cursor: 'pointer', width: 'fit-content' } }, h('input', { type: 'checkbox', checked: snapshots, onchange: (e) => ((snapshots = e.target.checked), loadVersions()) }), 'pokaż snapshoty');

    const save = h('button.btn.primary', {}, icon(isNew ? 'plus' : 'check'), isNew ? 'Utwórz instancję' : 'Zapisz');
    const m = HS.modal({
      title: isNew ? 'Nowa instancja' : `Edytuj: ${instance.name}`,
      icon: 'cube',
      body: h(
        'div.form',
        HS.field('Nazwa', nameInput),
        HS.field('Ikona', iconPick),
        h('div.two', h('div.field', h('span', 'Wersja Minecrafta'), versionSel, snapToggle), HS.field('Wersja loadera', loaderVerSel)),
        HS.field('Loader modów', loaderSeg, loaderHint),
        optRow,
        advanced,
      ),
      foot: [h('button.btn.ghost', { onclick: () => m.close() }, 'Anuluj'), save],
    });
    save.onclick = () =>
      HS.busy(save, async () => {
        if (!data.mcVersion) return HS.toast('warning', 'Wybierz wersję Minecrafta.');
        const payload = { ...data, name: data.name.trim() || `${LOADERS[data.loader].name} ${data.mcVersion}` };
        const res = await attempt(() => (isNew ? api.instances.create(payload) : api.instances.update(instance.id, payload)), isNew ? 'Instancja utworzona – kliknij GRAJ, aby ją pobrać.' : 'Zapisano zmiany.');
        if (!res) return;
        // Saved: the window goes now. A list that cannot be refreshed this moment must not leave „Utwórz” on screen –
        // a second press would make a second instance.
        m.close();
        await attempt(async () => {
          await state.refreshInstances();
          if (isNew) await state.selectInstance(res.id);
        });
        // A new instance starts with the launcher's own settings – one quiet offer to bring the player's over.
        if (isNew) HS.officialUi.offerOptions(res);
      });
    loadVersions();
  }
  HS.editInstance = editInstance;

  // Whether this computer has an official Minecraft with settings to bring over (asked when the tab opens).
  let hasOfficialOptions = false;

  /**
   * „Duplikuj”: says first what the copy gets and what stays with the original. The copy takes a while on a big
   * instance – it is on the list at once („Kopiowanie…”, see render) and this ends when it is complete.
   */
  async function duplicate(i) {
    const ok = await HS.confirmDialog({
      title: 'Zduplikować instancję?',
      text: `Launcher skopiuje „${i.name}” razem z modami, światami i ustawieniami. Logi, raporty awarii, kopie zapasowe światów, zrzuty ekranu i wyniki testów FPS zostają przy oryginale. Duża instancja może się kopiować kilka minut.`,
      confirm: 'Duplikuj',
    });
    if (!ok) return;
    const copy = await attempt(() => api.instances.duplicate(i.id));
    if (copy) HS.toast('ok', `Gotowe – kopia „${copy.name}” jest na liście instancji.`);
    await state.refreshInstances();
  }

  // How far each copy and modpack install is – the bar on the card of the instance being made. From the launcher's
  // progress events: only that bar changes, the grid is not drawn again (a card replaced under the mouse eats a click).
  const madeSoFar = new Map(); // instance id → percent (null while the files are still being counted)
  function paintBar(bar, pct) {
    return clear(bar, h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })), h('span', pct == null ? '' : `${pct}%`));
  }
  api.on('task:progress', (p) => {
    if (!p?.instanceId || !['copy', 'modpack'].includes(p.scope)) return;
    const pct = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : null;
    madeSoFar.set(p.instanceId, pct);
    for (const bar of document.querySelectorAll(`[data-making="${p.instanceId}"]`)) paintBar(bar, pct);
  });

  /** What an instance still being made waits for – the launcher refuses the same with these words. */
  const waitText = (i) => (i.pending === 'copy' ? 'Poczekaj, aż launcher skończy kopiować tę instancję.' : 'Poczekaj, aż launcher skończy instalować tę paczkę modów.');

  async function desktopShortcut(i) {
    const res = await attempt(() => api.shortcuts.desktop(i.id));
    if (res) HS.toast('ok', 'Gotowe – skrót jest na pulpicie. Dwuklik uruchomi launcher i od razu tę grę.', 7000);
  }

  /**
   * Everything one can do with an instance – the „…” menu of its card and the „Ustawienia” tab of its own page
   * (views/instance.js) are made from this one list: { id, icon, label, hint (the menu), text (one plain line of
   * help – the page), danger, disabled, title, onClick }.
   */
  function actionsOf(i) {
    // Still being copied or installed: only its folder opens – starting, changing or removing it waits until it is done.
    const wait = i.pending ? { disabled: true, title: waitText(i) } : {};
    return [
      { id: 'play', icon: 'play', label: 'Graj', ...wait, onClick: () => HS.play(i.id) },
      { id: 'lan', icon: 'users', label: 'Graj ze znajomymi', hint: 'bez serwera', text: 'Otwórz swój świat dla znajomych – bez serwera i bez przekierowywania portów.', ...wait, onClick: () => HS.lanUi.open(i) },
      { id: 'edit', icon: 'pen', label: 'Edytuj', text: 'Nazwa, ikona, wersja Minecrafta, loader, pamięć RAM i Java tej instancji.', ...wait, onClick: () => editInstance(i) },
      { id: 'mods', icon: 'puzzle', label: 'Mody', ...wait, onClick: () => state.selectInstance(i.id).then(() => HS.go('mods')) },
      { id: 'folder', icon: 'folder', label: 'Otwórz folder', text: 'Pliki tej instancji na dysku: mody, światy, zrzuty ekranu i ustawienia.', onClick: () => attempt(() => api.app.openFolder(i.id)) },
      { id: 'duplicate', icon: 'copy', label: 'Duplikuj', text: 'Druga taka sama instancja – z modami, światami i ustawieniami. Dobra do prób.', ...wait, onClick: () => duplicate(i) },
      { id: 'share', icon: 'share', label: 'Udostępnij', hint: 'kod albo plik', text: 'Wyślij tę instancję znajomemu: krótki kod albo plik z modami i ustawieniami.', ...wait, onClick: () => HS.shareUi.exportDialog(i) },
      // options.txt without starting the game (FOV, keys…) – the dialog itself is locked while the game runs
      { id: 'quick', icon: 'gamepad', label: 'Szybkie ustawienia gry', hint: 'FOV, klawisze', text: 'Pole widzenia, jasność, czułość myszy, język gry i klawisze – bez włączania Minecrafta.', ...wait, onClick: () => HS.gameOptionsUi.open(i) },
      ...(hasOfficialOptions ? [{ id: 'official', icon: 'sliders', label: 'Przenieś ustawienia z Minecrafta', text: 'Skopiuj klawisze i ustawienia z oficjalnego launchera Minecrafta do tej instancji.', ...wait, onClick: () => HS.officialUi.importOptions(i) }] : []),
      // a .lnk that starts the launcher straight into this instance's game (Windows only)
      ...(state.info?.platform === 'win32' ? [{ id: 'shortcut', icon: 'monitor', label: 'Skrót na pulpicie', text: 'Ikona na pulpicie, która od razu włącza tę instancję.', ...wait, onClick: () => desktopShortcut(i) }] : []),
      {
        id: 'repair',
        icon: 'wrench',
        label: 'Napraw instancję',
        text: 'Gra się nie włącza? Przy następnym starcie launcher sprawdzi wszystkie pliki gry. Nic nie usuwa.',
        ...wait,
        onClick: async () => {
          // Nothing is deleted: the next start checks every game file and installs the loader again.
          if (!(await attempt(() => api.instances.repair(i.id)))) return;
          HS.toast('ok', `Gotowe – przy następnym uruchomieniu launcher sprawdzi wszystkie pliki gry${i.loader !== 'vanilla' ? ` i zainstaluje ${LOADERS[i.loader]?.name ?? 'loader'} od nowa` : ''}. Światy, mody i ustawienia zostają bez zmian.`, 8000);
          await state.refreshInstances();
        },
      },
      {
        id: 'remove',
        icon: 'trash',
        label: 'Usuń',
        text: 'Usuwa instancję razem ze światami, modami i ustawieniami. Tego nie da się cofnąć.',
        danger: true,
        ...wait,
        onClick: async () => {
          const ok = await HS.confirmDialog({ title: 'Usunąć instancję?', text: `„${i.name}” zostanie usunięta razem ze światami, modami i ustawieniami. Tego nie da się cofnąć.`, confirm: 'Usuń na zawsze', danger: true });
          if (!ok) return;
          if (await attempt(() => api.instances.remove(i.id), 'Instancja usunięta.')) await state.refreshInstances();
        },
      },
    ];
  }
  /** The „…” menu of an instance. `page: false` on the instance's own page (it is open already). */
  function actions(i, anchor, { page = true } = {}) {
    const list = actionsOf(i);
    const last = list.pop(); // „Usuń” stands apart, under a line
    HS.menu(anchor, [...(page ? [{ icon: 'arrow-right', label: 'Otwórz stronę instancji', hint: 'mody, światy, konsola', onClick: () => HS.instanceUi.open(i.id) }] : []), ...list, '-', last]);
  }

  function render(root) {
    const grid = h('div.inst-grid');
    const draw = () => {
      const sel = state.instance?.id;
      // Mod updates the background check found – a badge on the instance that leads to the list.
      const updates = new Map((state.updates?.instances ?? []).map((u) => [u.id, u.count]));
      clear(
        grid,
        state.instances.map((i) => {
          const run = state.running.get(i.id);
          const news = updates.get(i.id);
          const making = i.pending ? (i.pending === 'copy' ? 'Kopiowanie…' : 'Instalowanie…') : null;
          return h(
            `div.inst-card${i.id === sel ? '.selected' : ''}${making ? '.making' : ''}`,
            {
              tabIndex: 0,
              onclick: () => state.selectInstance(i.id),
              ondblclick: () => !making && editInstance(i),
              // the keyboard: Enter on a card opens the instance's own page
              onkeydown: (e) => e.key === 'Enter' && e.target === e.currentTarget && (e.preventDefault(), HS.instanceUi.open(i.id)),
              oncontextmenu: (e) => (e.preventDefault(), actions(i, e.currentTarget.querySelector('.more'))),
            },
            run ? h('span.running-badge', HS.chip(run === 'preparing' ? 'Pobieranie' : 'W grze', 'ok', 'play')) : null,
            h(
              'div.top',
              tile(i, 48),
              h('div.grow', HS.raw(h('h3.ellipsis', i.name)), h('div.dim', { style: { fontSize: '12.5px' } }, `Minecraft ${i.mcVersion}`)),
              // the instance's own page: its mods, worlds, servers, screenshots, console and settings in one place
              run ? null : h('button.btn.sm.icon.ghost.inst-open', { type: 'button', title: 'Otwórz stronę instancji – mody, światy, konsola', 'aria-label': 'Otwórz stronę instancji', onclick: (e) => (e.stopPropagation(), HS.instanceUi.open(i.id)), ondblclick: (e) => e.stopPropagation() }, icon('arrow-right')),
            ),
            h(
              'div.chips',
              // (first in the row, not in the corner: a long name would run under it)
              making ? h('span.chip.accent', h('span.spinner'), making) : null,
              HS.chip(LOADERS[i.loader]?.name ?? i.loader, i.loader === 'vanilla' ? null : 'accent', i.loader === 'vanilla' ? 'cube' : 'puzzle'),
              i.optimized && i.loader !== 'vanilla' ? HS.chip('Zoptymalizowana', 'ok', 'bolt') : null,
              HS.hammerClientOn(i) ? HS.chip('Hammer Client', 'accent', 'hammer') : null,
              i.modpack ? HS.chip(i.modpack.version ? `Paczka ${i.modpack.version}` : 'Paczka modów', null, 'box') : null,
              news
                ? h('button.chip.accent.update-badge', { type: 'button', title: 'Zobacz, co można zaktualizować', onclick: (e) => (e.stopPropagation(), HS.openUpdates(i.id)), ondblclick: (e) => e.stopPropagation() }, icon('arrow-up'), fmt.count(news, 'aktualizacja', 'aktualizacje', 'aktualizacji'))
                : null,
            ),
            h(
              'div.foot',
              making ? paintBar(h('div.making-bar', { dataset: { making: i.id } }), madeSoFar.get(i.id) ?? null) : [icon('clock'), h('span', i.playTimeMs ? fmt.duration(i.playTimeMs) : 'jeszcze nie grano')],
              h('button.btn.sm.icon.ghost.more', { title: 'Więcej', 'aria-label': 'Więcej opcji', onclick: (e) => (e.stopPropagation(), actions(i, e.currentTarget)) }, icon('ellipsis')),
              h('button.btn.sm.primary', { style: { marginLeft: 0 }, disabled: Boolean(run || making), title: making ? waitText(i) : null, onclick: (e) => (e.stopPropagation(), HS.play(i.id)) }, icon('play'), 'Graj'),
            ),
          );
        }),
        h('button.inst-card.new-card', { onclick: () => editInstance() }, icon('plus'), h('b', 'Nowa instancja'), h('small.dim', 'Dowolna wersja i loader')),
      );
    };

    clear(
      root,
      h(
        'div.page',
        HS.pageHead({
          icon: 'cubes',
          title: 'Instancje',
          text: 'Każda instancja ma własne mody, światy i ustawienia – nic się nie miesza.',
          actions: [
            h('button.btn', { title: 'Z kodu lub pliku – instancja, którą ktoś Ci udostępnił', onclick: () => HS.shareUi.importDialog() }, icon('share'), 'Z kodu lub pliku'),
            h('button.btn', { title: 'Z innego launchera – CurseForge, Prism Launcher, MultiMC', 'aria-label': 'Z innego launchera', onclick: () => HS.importerUi.open() }, icon('arrow-right-in'), h('span.wide', 'Z innego launchera')),
            h('button.btn', { title: 'Importuj paczkę modów (.mrpack)', 'aria-label': 'Importuj .mrpack', onclick: (e) => HS.importModpack(e.currentTarget) }, icon('import'), h('span.wider', 'Importuj .mrpack')),
            h('button.btn', { title: 'Otwórz folder instancji', 'aria-label': 'Folder', onclick: () => attempt(() => api.app.openFolder(null, 'instances')) }, icon('folder'), h('span.wider', 'Folder')),
            h('button.btn.primary', { onclick: () => editInstance() }, icon('plus'), 'Nowa instancja'),
          ],
        }),
        grid,
      ),
    );
    draw();
    HS.officialUi.info().then((o) => (hasOfficialOptions = Boolean(o.options)));
    const offs = [bus.on('instances', draw), bus.on('settings', draw), bus.on('game', draw), bus.on('updates', draw)];
    return () => offs.forEach((f) => f());
  }

  HS.importModpack = (btn) =>
    HS.busy(btn, async () => {
      const inst = await attempt(() => api.modpacks.import());
      if (inst) {
        HS.toast('ok', `Zaimportowano paczkę „${inst.name}”.`);
        await state.refreshInstances();
        await state.selectInstance(inst.id);
      }
    });

  /** For the instance's own page: the list of what can be done with it, and its „…” menu. */
  HS.instanceActions = {
    list: actionsOf,
    menu: actions,
    /** Whether the official launcher has settings to bring over is asked once – the page asks before it draws. */
    ready: () => HS.officialUi.info().then((o) => (hasOfficialOptions = Boolean(o.options)), () => {}),
  };
  HS.views.instances = { title: 'Instancje', icon: 'cubes', render };
})();
