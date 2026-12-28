'use strict';
/* Instancje – separate game setups (version + loader + mods), with an editor for creating and changing them.
   Every instance is a floating island (assets/scenes/isles, HS.isleOf): the picked one in the middle, its neighbours
   beside it – the arrows, the wheel, ← → and a click bring another one to the middle and pick it. The dock along the
   bottom belongs to the picked instance: its mods, worlds, screenshots and settings, „Nowa” and GRAJ. The other view is
   a grid of cards with every instance at once (settings instancesView). */

(() => {
  const { api, h, clear, icon, fmt, LOADERS, TILES, tile, bus, state, attempt } = HS;

  /* ── the islands ── */
  const ISLE_NAMES = { hammer: 'Kuźnia', survival: 'Survival', pvp: 'Arena PvP', creative: 'Kreatywny', skyblock: 'Skyblock', tech: 'Technika', magic: 'Magia', nether: 'Nether', end: 'End', winter: 'Zima', desert: 'Pustynia', ocean: 'Ocean' };
  // what an instance is called says best what it is…
  const BY_NAME = [
    ['pvp', /pvp|bed ?wars|duel|sky ?wars|arena|walka/],
    ['skyblock', /sky ?block|one ?block|wyspa/],
    ['creative', /creative|kreaty|budow|build/],
    ['tech', /tech|create|industr|factory|fabryk|maszyn/],
    ['magic', /magi|rpg|czar|wizard|botania|adventure|przygod/],
    ['nether', /nether|piek/],
    ['end', /\bend\b|ender|kosmos|space/],
    ['winter', /zim|winter|snow|snie|swiat(a|eczn)|christmas/],
    ['desert', /pustyn|desert|egipt|egypt/],
    ['ocean', /ocean|morz|morsk|\bsea\b|aqua|pirat/],
    ['survival', /surviv|ekip|vanilla|smp|realm|znajom/],
    ['hammer', /hammer|mlot/],
  ];
  // …then its icon and its loader
  const BY_ICON = { hammer: 'hammer', grass: 'survival', diamond: 'ocean', sword: 'pvp', pickaxe: 'desert', creeper: 'skyblock', nether: 'nether', end: 'end', rocket: 'tech', star: 'magic' };
  const BY_LOADER = { vanilla: 'survival', forge: 'tech', neoforge: 'tech' };
  /**
   * The island of an instance: the one the player picked, else one that fits its name, icon or loader – and not one an
   * older instance stands on already, as long as there are free ones (only the name may repeat an island).
   */
  function isleOf(instance) {
    const ISLES = HS.scene?.ISLES ?? Object.keys(ISLE_NAMES);
    if (ISLES.includes(instance?.isle)) return instance.isle;
    const named = (i) => BY_NAME.find(([, re]) => re.test(HS.plain(i.name)))?.[0] ?? null;
    const taken = new Set();
    const all = [...state.instances].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || String(a.id).localeCompare(String(b.id)));
    if (!all.some((i) => i.id === instance?.id)) return named(instance ?? { name: '' }) ?? BY_ICON[instance?.icon] ?? 'hammer';
    for (const i of all) {
      let isle = ISLES.includes(i.isle) ? i.isle : named(i);
      if (!isle) {
        const wishes = [BY_ICON[i.icon], BY_LOADER[i.loader], ...ISLES].filter(Boolean);
        isle = wishes.find((x) => !taken.has(x)) ?? wishes[0];
      }
      if (i.id === instance.id) return isle;
      taken.add(isle);
    }
    return 'hammer';
  }
  /** Its picture; without one (a picture that is missing) the instance's icon, big. */
  function islePic(instance, isle = isleOf(instance)) {
    const src = HS.scene?.isle(isle);
    return src ? h('img.isle-img', { src, alt: '', draggable: 'false', decoding: 'async' }) : h('span.isle-img.no-pic', tile(instance, 150));
  }
  HS.isleOf = isleOf;
  HS.islePic = islePic;

  /** The twelve islands to pick from, and „Automatycznie”. */
  function islePicker(value, onPick) {
    const el = h('div.isle-pick', { role: 'radiogroup', 'aria-label': 'Wyspa' });
    const draw = (v) =>
      clear(
        el,
        [null, ...(HS.scene?.ISLES ?? [])].map((id) =>
          h(
            `button.slot${v === id ? '.gold.on' : ''}`,
            { type: 'button', role: 'radio', 'aria-checked': String(v === id), dataset: { isle: id ?? 'auto' }, onclick: () => (draw(id), onPick(id)) },
            id && HS.scene.isle(id) ? h('img', { src: HS.scene.isle(id), alt: '', loading: 'lazy' }) : icon('magic'),
            h('span', id ? ISLE_NAMES[id] : 'Sama się dobierze'),
          ),
        ),
      );
    draw(HS.scene?.ISLES.includes(value) ? value : null);
    return el;
  }
  /** „Zmień wyspę”: a click on an island is saved at once. */
  function isleDialog(i) {
    const m = HS.modal({
      title: 'Wyspa tej instancji',
      icon: 'image',
      wide: true,
      body: h('div.form', h('p.muted', 'To tylko wygląd w launcherze – świat i mody zostają takie same.'), islePicker(i.isle ?? null, (isle) => attempt(async () => (await api.instances.update(i.id, { isle }), await state.refreshInstances())))),
      foot: [h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Gotowe')],
    });
  }

  /** The big gold button of an instance: GRAJ, „Zatrzymaj”, or what it waits for. */
  function goButton(i, cls = '') {
    const run = i ? state.running.get(i.id) : null;
    const live = run === 'running' || run === 'starting';
    return h(
      `button.go${cls}${live ? '.running' : ''}`,
      { type: 'button', disabled: !i || run === 'preparing' || Boolean(!run && i?.pending), title: !run && i?.pending ? waitText(i) : null, onclick: () => (live ? HS.stop(i.id) : HS.play(i.id)) },
      live ? [HS.line('stop'), 'ZATRZYMAJ'] : run === 'preparing' ? [h('span.spinner'), 'PRZYGOTOWANIE'] : i?.pending ? [h('span.spinner'), i.pending === 'copy' ? 'KOPIOWANIE' : 'INSTALOWANIE'] : [HS.line('play'), 'GRAJ'],
    );
  }
  HS.goButton = goButton;

  /** Create (no instance) or edit an instance. */
  function editInstance(instance = null) {
    const isNew = !instance;
    const data = {
      name: instance?.name ?? '',
      icon: instance?.icon ?? 'hammer',
      isle: instance?.isle ?? null,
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
        h('details.isle-field', h('summary', 'Wyspa w launcherze'), islePicker(data.isle, (v) => (data.isle = v))),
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
      { id: 'isle', icon: 'image', label: 'Zmień wyspę', text: 'Pływająca wyspa, na której stoi ta instancja w launcherze.', ...wait, onClick: () => isleDialog(i) },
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

  /** The other ways to get an instance – beside „Nowa”. */
  const moreWays = (anchor) =>
    HS.menu(anchor, [
      { icon: 'plus', label: 'Nowa instancja', hint: 'dowolna wersja', onClick: () => editInstance() },
      '-',
      { icon: 'share', label: 'Z kodu lub pliku', hint: 'od znajomego', title: 'Z kodu lub pliku – instancja, którą ktoś Ci udostępnił', onClick: () => HS.shareUi.importDialog() },
      { icon: 'arrow-right-in', label: 'Z innego launchera', hint: 'CurseForge, Prism…', title: 'Z innego launchera – CurseForge, Prism Launcher, MultiMC', onClick: () => HS.importerUi.open() },
      { icon: 'import', label: 'Importuj .mrpack', hint: 'paczka modów', title: 'Importuj paczkę modów (.mrpack)', onClick: () => HS.importModpack(null) },
      '-',
      { icon: 'folder', label: 'Otwórz folder instancji', onClick: () => attempt(() => api.app.openFolder(null, 'instances')) },
    ]);
  const newButtons = () =>
    h(
      'div.split',
      h('button.glass-btn.new-inst', { type: 'button', title: 'Nowa instancja (Ctrl+N)', onclick: () => editInstance() }, HS.line('plus'), 'Nowa'),
      h('button.glass-btn.more-ways', { type: 'button', title: 'Więcej sposobów: z kodu, z innego launchera, z pliku .mrpack', 'aria-label': 'Więcej sposobów na instancję', onclick: (e) => moreWays(e.currentTarget) }, HS.line('down')),
    );

  /*
   * What the dock tells about an instance – how many mods are on, how many worlds and screenshots it has. Asked once
   * the instance has stood in the middle for a moment, and kept for a minute (the lists are read from the disk).
   */
  const counted = new Map(); // instance id → { at, mods, worlds, shots }
  async function countOf(id) {
    const kept = counted.get(id);
    if (kept && Date.now() - kept.at < 60_000) return kept;
    const [mods, worlds, shots] = await Promise.all([api.content.list(id, 'mod').catch(() => null), api.worlds.list(id).catch(() => null), api.gallery.list(id).catch(() => null)]);
    const found = { at: Date.now(), mods: mods ? mods.filter((m) => m.enabled !== false).length : null, worlds: worlds?.length ?? null, shots: shots?.length ?? null };
    counted.set(id, found);
    return found;
  }

  const playedLine = (i) => (i.playTimeMs >= 60_000 ? `Minecraft ${i.mcVersion} · ${fmt.duration(i.playTimeMs)} gry` : `Minecraft ${i.mcVersion} · jeszcze nie grano`);
  const makingText = (i) => (i.pending ? (i.pending === 'copy' ? 'Kopiowanie…' : 'Instalowanie…') : null);
  const updatesOf = (i) => (state.updates?.instances ?? []).find((u) => u.id === i.id)?.count ?? 0;
  const updateBadge = (i) => {
    const news = updatesOf(i);
    return news ? h('button.chip.accent.update-badge', { type: 'button', title: 'Zobacz, co można zaktualizować', onclick: (e) => (e.stopPropagation(), HS.openUpdates(i.id)), ondblclick: (e) => e.stopPropagation() }, icon('arrow-up'), fmt.count(news, 'aktualizacja', 'aktualizacje', 'aktualizacji')) : null;
  };

  function render(root) {
    let view = state.settings.instancesView === 'grid' ? 'grid' : 'isles';
    let stop = () => {};
    const toggle = () =>
      h(
        'div.view-pick',
        { role: 'group', 'aria-label': 'Widok' },
        [['isles', 'globe', 'Wyspy'], ['grid', 'grid', 'Wszystkie naraz']].map(([id, ic, label]) =>
          h(`button.glass-btn${view === id ? '.on' : ''}`, { type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(view === id), dataset: { view: id }, onclick: () => show(id) }, HS.line(ic)),
        ),
      );
    function show(id) {
      if (id !== view) {
        view = id;
        state.settings.instancesView = id;
        api.settings.set({ instancesView: id }).catch(() => {}); // (quietly – the page draws itself)
        HS.scene?.page('instances');
      }
      stop();
      stop = (view === 'grid' ? drawGrid : drawIsles)(root, toggle) ?? (() => {});
    }
    show(view);
    HS.officialUi.info().then((o) => (hasOfficialOptions = Boolean(o.options)));
    return () => stop();
  }

  /* ── the islands ── */
  function drawIsles(root, toggle) {
    const sky = h('div.isles', { tabIndex: 0, role: 'listbox', 'aria-label': 'Instancje' });
    const dots = h('div.isle-dots', { 'aria-hidden': 'true' });
    const tools = h('div.isle-tools');
    const dock = h('div.dock.glass.isle-dock', { role: 'group', 'aria-label': 'Wybrana instancja' });
    const els = new Map(); // instance id → its island on the page
    let at = 0; // which instance stands in the middle
    let saving = 0; // the pick is saved a moment after the last step (the wheel turns several islands at once)
    let countTimer = 0;
    const list = () => state.instances;
    const inst = () => list()[at] ?? null;

    /** How far an island is from the middle: with three and more they go round. */
    function offset(n) {
      const len = list().length;
      let d = n - at;
      if (len > 2) {
        if (d > len / 2) d -= len;
        if (d < -len / 2) d += len;
      }
      return d;
    }
    const pickNow = () => {
      clearTimeout(saving);
      saving = 0;
      const i = inst();
      if (i && i.id !== state.instance?.id) return state.selectInstance(i.id).catch(() => {});
      return Promise.resolve();
    };
    function move(to) {
      const len = list().length;
      if (!len) return;
      at = len > 2 ? (to + len) % len : Math.max(0, Math.min(len - 1, to));
      place();
      drawDock();
      clearTimeout(saving);
      saving = setTimeout(pickNow, 260);
    }

    /** Puts every island where it belongs – only styles change, so the move is one smooth glide. */
    function place() {
      list().forEach((i, n) => {
        const el = els.get(i.id);
        if (!el) return;
        const d = offset(n);
        const far = Math.abs(d);
        el.dataset.at = far > 2 ? 'out' : String(d);
        el.setAttribute('aria-selected', String(d === 0));
        el.querySelector('.plate').classList.toggle('on', d === 0);
      });
      clear(dots, list().length > 3 ? list().map((i, n) => h(`i${n === at ? '.on' : ''}`)) : null);
    }

    function drawPlate(i) {
      const el = els.get(i.id);
      if (!el) return;
      const run = state.running.get(i.id);
      const making = makingText(i);
      const live = run === 'running' || run === 'starting';
      clear(
        el.querySelector('.plate'),
        HS.raw(h('b', i.name)),
        making
          ? h('div.making-bar', { dataset: { making: i.id } }, h('span', making))
          : h('small', live ? [h('i.dot.on', { 'aria-hidden': 'true' }), 'W grze'] : run === 'preparing' ? 'Pobieranie…' : playedLine(i)),
      );
      if (making) {
        const bar = el.querySelector('.making-bar');
        paintBar(bar, madeSoFar.get(i.id) ?? null);
        bar.prepend(h('small', making));
      }
      el.classList.toggle('making', Boolean(making));
      el.classList.toggle('live', live);
    }

    /** The list changed (a new instance, a copy, one removed, renamed): islands that stay keep their element. */
    function draw() {
      const known = new Set(list().map((i) => i.id));
      for (const [id, el] of els) if (!known.has(id)) (el.remove(), els.delete(id));
      const sel = list().findIndex((i) => i.id === state.instance?.id);
      if (sel >= 0 && !saving) at = sel;
      at = Math.min(at, Math.max(0, list().length - 1));
      for (const i of list()) {
        let el = els.get(i.id);
        const isle = isleOf(i);
        if (!el) {
          el = h(
            'div.isle',
            {
              role: 'option',
              dataset: { id: i.id },
              onclick: () => {
                const n = list().findIndex((x) => x.id === i.id);
                if (n !== at) return move(n);
                return pickNow().then(() => HS.instanceUi.open(i.id));
              },
              oncontextmenu: (e) => {
                e.preventDefault();
                const now = list().find((x) => x.id === i.id);
                if (now) actions(now, el.querySelector('.plate'));
              },
            },
            h('div.isle-pic'),
            h('div.plate.glass'),
          );
          els.set(i.id, el);
          sky.append(el);
        }
        if (el.dataset.isle !== isle) {
          el.dataset.isle = isle;
          clear(el.querySelector('.isle-pic'), islePic(i, isle));
        }
        el.title = i.name;
        drawPlate(i);
      }
      place();
      drawDock();
      drawTools();
    }

    function drawTools() {
      clear(tools, toggle());
      sky.classList.toggle('few', list().length < 2);
    }

    function drawDock() {
      const i = inst();
      if (!i) {
        return clear(dock, h('div.grow', h('b.h', 'Brak instancji'), h('div.muted', 'Utwórz pierwszą instancję, aby zagrać.')), newButtons());
      }
      const go = (tab) => pickNow().then(() => HS.instanceUi.open(i.id, tab));
      const kept = counted.get(i.id);
      const n = (v, ...words) => (v == null ? '…' : fmt.count(v, ...words));
      const part = (id, ic, label, text) => h('button.glass-btn.dock-tab', { type: 'button', dataset: { open: id }, onclick: () => go(id) }, HS.line(ic), h('span', h('b', label), h('small', text)));
      clear(
        dock,
        part('mods', 'puzzle', 'Mody', kept ? (kept.mods ? n(kept.mods, 'włączony', 'włączone', 'włączonych') : 'brak modów') : '…'),
        part('worlds', 'globe', 'Światy', kept ? (kept.worlds ? n(kept.worlds, 'świat', 'światy', 'światów') : 'brak światów') : '…'),
        part('shots', 'image', 'Zrzuty', kept ? (kept.shots ? n(kept.shots, 'zdjęcie', 'zdjęcia', 'zdjęć') : 'brak zdjęć') : '…'),
        part('settings', 'cog', 'Ustawienia', 'pamięć, Java'),
        updateBadge(i),
        h('span.grow'),
        h('button.glass-btn.icon.more', { type: 'button', title: 'Więcej', 'aria-label': 'Więcej opcji', onclick: (e) => actions(i, e.currentTarget) }, icon('ellipsis')),
        newButtons(),
        goButton(i, '.play-btn'),
      );
      if (kept && Date.now() - kept.at < 60_000) return undefined;
      clearTimeout(countTimer);
      countTimer = setTimeout(() => countOf(i.id).then(() => dock.isConnected && inst()?.id === i.id && HS.afterPress(drawDock)), kept ? 1500 : 320);
      return undefined;
    }

    /* the wheel, the arrows, the keyboard, a drag */
    let turned = 0;
    sky.addEventListener('wheel', (e) => {
      e.preventDefault();
      const now = performance.now();
      if (now - turned < 190) return;
      turned = now;
      move(at + (Math.sign(Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) || 0));
    }, { passive: false });
    const onKey = (e) => {
      if (e.target.closest?.('input,textarea,select,.menu') || document.querySelector('.overlay,.menu') || HS.tourUi?.active?.() || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') move(at - 1);
      else if (e.key === 'ArrowRight') move(at + 1);
      else if (e.key === 'Enter' && document.activeElement === sky && inst()) pickNow().then(() => HS.instanceUi.open(inst().id));
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);

    const arrow = (dir, ic, label) => h(`button.glass.isle-arrow.${dir > 0 ? 'next' : 'prev'}`, { type: 'button', title: label, 'aria-label': label, onclick: () => move(at + dir) }, HS.line(ic));
    clear(root, h('div.page.stage-page.isles-page', h('h1.sr', 'Instancje'), sky, arrow(-1, 'left', 'Poprzednia instancja'), arrow(1, 'right', 'Następna instancja'), tools, dots, dock));
    sky.classList.add('fresh'); // (no glide while the page is being built)
    draw();
    requestAnimationFrame(() => requestAnimationFrame(() => sky.classList.remove('fresh')));

    const plates = () => (list().forEach(drawPlate), drawDock());
    const changed = () => (counted.clear(), draw());
    const offs = [bus.on('instances', draw), bus.on('settings', draw), bus.on('game', plates), bus.on('updates', drawDock), bus.on('content', changed)];
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(countTimer);
      if (saving) pickNow();
      offs.forEach((f) => f());
    };
  }

  /* ── every instance at once, as cards ── */
  function drawGrid(root, toggle) {
    const grid = h('div.inst-grid');
    const draw = () => {
      const sel = state.instance?.id;
      clear(
        grid,
        state.instances.map((i) => {
          const run = state.running.get(i.id);
          const making = makingText(i);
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
            h('div.inst-isle', { 'aria-hidden': 'true' }, islePic(i)),
            h(
              'div.top',
              h('div.grow', HS.raw(h('h3.ellipsis', i.name)), h('div.dim', { style: { fontSize: '12px' } }, `Minecraft ${i.mcVersion} · ${LOADERS[i.loader]?.name ?? i.loader}`)),
              // the instance's own page: its mods, worlds, servers, screenshots, console and settings in one place
              h('button.btn.sm.icon.ghost.inst-open', { type: 'button', title: 'Otwórz stronę instancji – mody, światy, konsola', 'aria-label': 'Otwórz stronę instancji', onclick: (e) => (e.stopPropagation(), HS.instanceUi.open(i.id)), ondblclick: (e) => e.stopPropagation() }, icon('arrow-right')),
            ),
            h(
              'div.chips',
              making ? h('span.chip.accent', h('span.spinner'), making) : null,
              i.optimized && i.loader !== 'vanilla' ? HS.chip('Zoptymalizowana', 'ok', 'bolt') : null,
              HS.hammerClientOn(i) ? HS.chip('Hammer Client', 'accent', 'hammer') : null,
              i.modpack ? HS.chip(i.modpack.version ? `Paczka ${i.modpack.version}` : 'Paczka modów', null, 'box') : null,
              updateBadge(i),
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
    clear(root, h('div.page', HS.pageHead({ icon: 'cubes', title: 'Instancje', text: 'Każda instancja ma własne mody, światy i ustawienia – nic się nie miesza.', actions: [toggle(), newButtons()] }), grid));
    draw();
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
  // (behind the cards the picture steps back, behind the islands it is the sky they float in)
  HS.views.instances = { title: 'Instancje', icon: 'cubes', render, lively: () => state.settings.instancesView !== 'grid' };
})();
