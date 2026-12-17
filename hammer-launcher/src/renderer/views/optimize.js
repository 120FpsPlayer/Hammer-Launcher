'use strict';
/* Optymalizacja – one-click tuning: RAM, Java flags, performance mods (Podstawowe / Turbo), graphics presets, process priority –
   and the FPS test (views/benchmark.js) that shows what it gave. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  // Each preset in one plain sentence.
  const JVM = [
    { value: 'recommended', icon: 'gauge', title: 'Zalecane (G1GC)', text: 'Dostrojone sprzątanie pamięci – krótkie przerwy, czyli gra bez przycięć. Najlepszy wybór dla większości.' },
    { value: 'zgc', icon: 'bolt', title: 'ZGC', text: 'Sprząta pamięć w tle, prawie bez przerw – dla mocnych PC (16 GB+, 6+ wątków) i dużych paczek modów.' },
    { value: 'vanilla', icon: 'cube', title: 'Domyślne Mojang', text: 'Tylko ustawienie pamięci, jak w oficjalnym launcherze – do porównań.' },
    { value: 'custom', icon: 'terminal', title: 'Własne', text: 'Twoje argumenty z ustawień instancji – dla zaawansowanych.' },
  ];
  const GFX = [
    { value: 'low', icon: 'heartbeat', title: 'Słaby komputer', text: 'Najlżejsze ustawienia: render 6 chunków, bez cieni, chmur i wygładzania. Dla starych laptopów.' },
    { value: 'fps', icon: 'bolt', title: 'Maks. FPS', text: 'Szybka grafika, render 8 chunków, bez cieni i chmur. Dla słabszych komputerów i PvP.' },
    { value: 'balanced', icon: 'sliders', title: 'Zrównoważony', text: 'Ładna grafika i wysoki FPS. Render 12 chunków, szybkie chmury.' },
    { value: 'quality', icon: 'sparkles', title: 'Jakość', text: 'Pełne efekty, daleki render (16 chunków) i VSync. Dla mocnych kart graficznych.' },
  ];
  // „Tryb laptopa”: how strong on battery (main: laptop.js PROFILES – the same three, the same numbers)
  const LAPTOP = [
    { value: 'light', icon: 'feather', label: 'Lekki', text: 'Na baterii: do 60 FPS, zasięg widzenia 8, mniej cząsteczek, bez cieni postaci.' },
    { value: 'saver', icon: 'seedling', label: 'Oszczędny', text: 'Na baterii: do 40 FPS, zasięg widzenia 7, bez shaderów – bateria trzyma wyraźnie dłużej.' },
    { value: 'max', icon: 'battery', label: 'Maks. bateria', text: 'Na baterii: do 30 FPS, zasięg widzenia 6, minimum cząsteczek, bez shaderów – najdłuższa gra bez ładowarki.' },
  ];
  const PRIORITY = [
    { value: 'normal', label: 'Normalny' },
    { value: 'above_normal', label: 'Podwyższony (zalecany)' },
    { value: 'high', label: 'Wysoki' },
  ];
  const TIERS = [
    { key: 'core', title: 'Podstawowe', text: 'Sprawdzone i bezpieczne – nie zmieniają rozgrywki.' },
    { key: 'turbo', title: 'Turbo', text: 'Dodatki dla mocnych procesorów. Część to wersje testowe – wyłącz je, jeśli coś działa dziwnie.' },
    { key: 'shaders', title: 'Shadery', text: 'Ładniejsza grafika kosztem FPS.' },
  ];
  const jvmTitle = (v) => JVM.find((j) => j.value === v)?.title ?? v;
  const gfxTitle = (v) => GFX.find((g) => g.value === v)?.title ?? v;
  /** A preset's frame limit in words: „VSync”, „bez limitu FPS” or „limit 144 FPS”. */
  const limitText = (fps, vsync) => (vsync ? 'VSync' : fps >= 260 ? 'bez limitu FPS' : `limit ${fps} FPS`);
  /** The graphics presets with the frame limit each one sets on this monitor. */
  function gfxList(info) {
    const hz = info.system.refreshHz;
    return GFX.map((p) => {
      const fps = info.maxFps?.[p.value];
      if (p.value === 'quality' || !fps) return p;
      return { ...p, limit: p.value === 'fps' ? 'Bez limitu FPS' : hz ? `Limit ${fps} FPS (monitor ${hz} Hz)` : `Limit ${fps} FPS` };
    });
  }
  const priorityLabel = (v) => ({ normal: 'normalny', above_normal: 'podwyższony', high: 'wysoki' })[v] ?? v;

  /** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3060". */
  function gpuName(raw) {
    if (!raw) return null;
    let s = String(raw);
    const angle = /^ANGLE \((.*)\)$/.exec(s);
    if (angle) s = angle[1].split(', ')[1] ?? angle[1];
    return s.replace(/\(R\)|\(TM\)|\(0x[0-9a-f]+\)/gi, '').replace(/\s*(Direct3D|vs_|OpenGL|Vulkan).*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 48) || null;
  }

  /** "Dlaczego?" – the recommendation explained, one point per setting. */
  function whyDialog(info) {
    const m = HS.modal({
      title: 'Dlaczego takie ustawienia?',
      icon: 'info',
      body: h(
        'div.why',
        h('p.muted', 'Launcher sprawdził Twój komputer i tę instancję. Oto, co proponuje i z jakiego powodu:'),
        info.recommendation.reasons.map((r) => h('div.why-item', h('span.why-icon', icon({ memory: 'memory', jvm: 'java', options: 'palette', mods: 'bolt' }[r.key] ?? 'check')), h('div', h('b', r.title), h('p', r.text)))),
      ),
      foot: [h('button.btn.primary', { onclick: () => m.close() }, 'Rozumiem')],
    });
  }

  /** The window after "Zoptymalizuj wszystko": what exactly was done. */
  function summaryDialog(instance, res) {
    const s = res.summary ?? {};
    const line = (ic, title, text) => h('div.why-item', h('span.why-icon.ok', icon(ic)), h('div', h('b', title), text ? h('p', text) : null));
    const mods = s.mods;
    const added = mods?.installed?.length ?? 0;
    const m = HS.modal({
      title: 'Gotowe – instancja zoptymalizowana',
      icon: 'check-circle',
      body: h(
        'div.why',
        h('p.muted', `Oto, co launcher zrobił dla „${instance.name}”:`),
        mods
          ? line(
              'bolt',
              added ? `Mody wydajnościowe: dodano ${added}${s.turbo ? ' (z dodatkami Turbo)' : ''}` : 'Mody wydajnościowe: komplet',
              [added ? `${mods.installed.join(', ')}.` : 'Wszystkie pasujące mody były już zainstalowane.', mods.missing?.length ? ` Jeszcze niedostępne dla Minecrafta ${instance.mcVersion}: ${mods.missing.join(', ')}.` : ''].join(''),
            )
          : null,
        line('memory', `Pamięć RAM: ${fmt.mb(s.memoryMb)}`, s.memoryAuto ? 'Dobierana automatycznie do komputera i liczby modów przy każdym starcie.' : 'Ustawiona ręcznie – launcher jej nie zmienia.'),
        line('java', `Flagi Javy: ${jvmTitle(s.jvmPreset)}`, `Dobrane do Javy ${s.javaMajor}, na której działa ta instancja.`),
        s.optionsPreset
          ? line(
              'palette',
              s.optionsPreset.maxFps ? `Grafika: ${s.optionsPreset.label} (${limitText(s.optionsPreset.maxFps, s.optionsPreset.vsync)})` : `Grafika: ${s.optionsPreset.label}`,
              s.optionsPreset.later ? 'Launcher zapisze ją, gdy zamkniesz grę – włączona gra nadpisałaby ustawienia przy wyjściu.' : 'Zapisana w ustawieniach gry tej instancji – klawisze i reszta ustawień zostały bez zmian.',
            )
          : null,
        line('gauge', `Priorytet gry: ${priorityLabel(s.priority)}`, 'System daje grze pierwszeństwo przed programami w tle.'),
        (res.warnings ?? []).map((w) => h('div.why-item', h('span.why-icon.warn', icon('warning')), h('div', h('p', w)))),
        h('p.hint', { style: { marginTop: '4px' } }, state.running.has(instance.id) ? 'Gra jest teraz włączona – zmiany zobaczysz po jej ponownym uruchomieniu.' : 'Zmiany zadziałają przy następnym uruchomieniu gry.'),
      ),
      foot: [h('button.btn.ghost', { onclick: () => m.close() }, 'Zamknij'), h('button.btn.primary', { disabled: state.running.has(instance.id), onclick: () => (m.close(), HS.play(instance.id)) }, icon('play'), 'Graj')],
    });
  }

  /** The exact arguments a preset starts the game with. */
  function flagsDialog(info, preset) {
    const flags = info.jvm.flags[preset] ?? [];
    const initial = info.jvm.initialMb?.[preset];
    const memory = [initial ? `-Xms${initial}M` : null, `-Xmx${info.jvm.memoryMb}M`].filter(Boolean);
    const text = [...memory, ...flags].join(' ');
    const m = HS.modal({
      title: `Flagi: ${jvmTitle(preset)}`,
      icon: 'java',
      wide: true,
      body: h(
        'div',
        h('p.muted', { style: { marginBottom: '12px' } }, `Z takimi argumentami launcher uruchomi tę instancję na Javie ${info.java.major}. Nieznane flagi nigdy nie zatrzymają gry – Java je po prostu pominie.`),
        h('div.flags', memory.map((f) => h('code', f)), flags.map((f) => h('code', f))),
        initial && initial === info.jvm.memoryMb ? h('p.hint', { style: { marginTop: '10px' } }, 'Gra od razu dostaje całą pamięć (-Xms równe -Xmx) – Java nie zatrzymuje się w trakcie gry, żeby ją powiększać.') : null,
      ),
      foot: [
        h('button.btn', { onclick: () => navigator.clipboard?.writeText(text).then(() => HS.toast('ok', 'Skopiowano flagi do schowka.'), () => HS.toast('err', 'Nie udało się skopiować.')) }, icon('copy'), 'Kopiuj'),
        h('button.btn.primary', { onclick: () => m.close() }, 'Zamknij'),
      ],
    });
  }

  function render(root) {
    const i0 = state.instance;
    if (!i0) {
      clear(root, h('div.page', h('div.page-head', h('div', h('h1', HS.pageMark('gauge'), 'Optymalizacja'))), h('div.card', HS.empty('cube', 'Brak instancji', 'Utwórz instancję, aby ją zoptymalizować.', h('button.btn.primary', { onclick: () => HS.editInstance() }, icon('plus'), 'Nowa instancja')))));
      // The first instance was just made (with the button above): the page draws itself for it.
      return bus.on('instances', () => state.instance && HS.refreshView());
    }
    const sysBox = h('div.sys', [1, 2, 3, 4].map(() => h('div.skeleton', { style: { height: '70px' } })));
    const autoCard = h('section.card');
    const ramCard = h('section.card');
    const jvmCard = h('section.card');
    const modsCard = h('section.card');
    const gfxCard = h('section.card');
    const sysCard = h('section.card');
    // „Test FPS” – its „Co dalej?” buttons do what this page does: optimise, or set a graphics preset.
    const bench = HS.benchUi.card({ optimize: () => root.querySelector('[data-install="all"]')?.click(), preset: (key) => applyGfx(key) });
    // „Shadery dopasowane do komputera” (views/shaders.js) – its installs wait for the page's others, and Iris going in redraws the mod list.
    const shaderCard = HS.shaderUi.card({ install: (btn, work) => install(btn, work), busy: () => working, changed: () => drawMods() });
    let info = null;
    let gfx = null;
    let turbo = false;
    let shaders = false;
    let working = false; // an install is running – everything that could start another one waits (also after a redraw)

    const inst = () => state.instance;
    const starters = () => root.querySelectorAll('[data-install]');
    /** „Zoptymalizuj wszystko” and „Zainstaluj”: one at a time – the other button and the two checkboxes wait. */
    function install(btn, work) {
      if (working) return null;
      working = true;
      for (const el of starters()) el.disabled = true;
      return HS.busy(btn, work).finally(() => {
        working = false;
        for (const el of starters()) el.disabled = el.dataset.install === 'none';
      });
    }

    async function load() {
      const above = Promise.allSettled([bench.load(), shaderCard.load()]);
      try {
        info = await api.optimizer.info(inst().id);
      } catch (err) {
        // Not four grey tiles for ever: what went wrong and a way to try again.
        clear(sysBox, h('div.card', { style: { gridColumn: '1 / -1' } }, HS.empty('warning', 'Nie udało się wczytać danych o komputerze', err.message, h('button.btn', { onclick: () => (clear(sysBox, [1, 2, 3, 4].map(() => h('div.skeleton', { style: { height: '70px' } }))), load()) }, icon('refresh'), 'Spróbuj ponownie'))));
        return;
      }
      gfx = info.recommendation.optionsPreset;
      const s = info.system;
      clear(
        sysBox,
        sysTile('memory', fmt.gb(s.totalMem, 0), `RAM · wolne ${fmt.gb(s.freeMem)}`),
        sysTile('cpu', `${s.cpuCores} ${fmt.plural(s.cpuCores, 'wątek', 'wątki', 'wątków')}`, s.cpuModel),
        sysTile('monitor', gpuName(s.gpu) ?? 'Karta graficzna', [s.gpu ? 'Karta graficzna' : 'nie rozpoznano', s.refreshHz ? `${s.refreshHz} Hz` : null].filter(Boolean).join(' · ')),
        sysTile('puzzle', fmt.count(info.modCount, 'mod', 'mody', 'modów'), `w „${inst().name}”`),
      );
      drawAuto();
      drawRam();
      drawJvm();
      drawGfx();
      drawSys();
      drawMods();
      // Opened from the note „Gra działa na słabszej karcie”: straight to the steps.
      if (HS.optimizeFocus === 'gpu') {
        HS.optimizeFocus = null;
        const steps = sysCard.querySelector('.gpu-help') ?? sysCard.querySelector('[data-tour="gpu"]');
        steps?.scrollIntoView({ block: 'center' });
        // The FPS test and shader cards above it fill in a moment later and push it down: once they are
        // there, centre it again – unless the player has already scrolled or clicked somewhere.
        let moved = false;
        const own = () => (moved = true);
        const kinds = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
        kinds.forEach((k) => addEventListener(k, own, { once: true, passive: true }));
        above.then(() => requestAnimationFrame(() => {
          kinds.forEach((k) => removeEventListener(k, own));
          if (!moved && steps?.isConnected) steps.scrollIntoView({ block: 'center' });
        }));
      }
    }
    const sysTile = (ic, value, sub) => h('div.card', icon(ic), h('div', { style: { minWidth: 0 } }, h('b.ellipsis', { title: value }, value), h('small.ellipsis', { style: { display: 'block' }, title: sub }, sub)));

    function drawAuto() {
      const i = inst();
      const r = info.recommendation;
      const modded = i.loader !== 'vanilla';
      const btn = h('button.btn.primary.big', { 'data-install': 'all', disabled: working }, icon('magic'), 'Zoptymalizuj wszystko');
      btn.onclick = () =>
        install(btn, async () => {
          const res = await attempt(() => api.optimizer.apply(i.id, { mods: modded, turbo, shaders, optionsPreset: r.optionsPreset, memoryMb: null, jvmPreset: r.jvmPreset }));
          if (!res) return;
          await state.refreshInstances();
          await load();
          // (the instance that was optimised – another one may have been picked while this was working)
          summaryDialog(state.instances.find((x) => x.id === i.id) ?? i, res);
        });
      clear(
        autoCard,
        h(
          'div.auto',
          h('div.auto-icon', icon('rocket')),
          h(
            'div.grow',
            h('h2', 'Jedno kliknięcie – więcej FPS'),
            h('p.muted', { style: { marginTop: '2px' } }, `Dla Twojego komputera: ${fmt.mb(r.memoryMb)} RAM, flagi „${jvmTitle(r.jvmPreset)}”, grafika „${gfxTitle(r.optionsPreset)}”${modded ? ` i mody wydajnościowe${turbo ? ' z dodatkami Turbo' : ''}` : ''}.`),
          ),
          h('button.btn.ghost', { onclick: () => whyDialog(info) }, icon('info'), 'Dlaczego?'),
          btn,
        ),
      );
    }

    function drawRam() {
      const i = inst();
      const total = info.system.totalMem / 1024 ** 2;
      const max = Math.max(2048, Math.min(32768, Math.floor((total * 0.8) / 512) * 512));
      const rec = info.recommendation.memoryMb;
      const auto = i.memoryMb == null;
      const value = h('div.value');
      const input = HS.range(h('input', { type: 'range', min: 1024, max, step: 512, value: i.memoryMb ?? rec }));
      const warn = h('div.hint');
      const upd = () => {
        const v = Number(input.value);
        input.style.setProperty('--p', `${((v - 1024) / (max - 1024)) * 100}%`);
        value.textContent = fmt.mb(v);
        warn.className = 'hint';
        if (v > total * 0.6) (warn.className = 'hint warn'), (warn.textContent = 'Za dużo – system i przeglądarka też potrzebują pamięci. Gra może się przycinać.');
        else if (v > 12288) (warn.className = 'hint warn'), (warn.textContent = 'Powyżej 12 GB Java dłużej sprząta pamięć – zwykle nie pomaga.');
        else if (v < rec - 1024) (warn.className = 'hint warn'), (warn.textContent = 'Mało pamięci dla tej instancji – możliwe zacięcia lub błąd „OutOfMemory”.');
        else warn.textContent = `Zalecane dla tej instancji: ${fmt.mb(rec)}.`;
      };
      const save = HS.debounce(() => attempt(() => api.instances.update(i.id, { memoryMb: Number(input.value) })).then(() => state.refreshInstances()), 400);
      input.addEventListener('input', () => {
        upd();
        if (autoToggle.querySelector('input').checked) autoToggle.querySelector('input').click();
        else save();
      });
      const autoToggle = HS.toggle(auto, async (v) => {
        await attempt(() => api.instances.update(i.id, { memoryMb: v ? null : Number(input.value) }));
        if (v) {
          input.value = rec;
          upd();
        }
        await state.refreshInstances();
      });
      const marks = [1024, Math.round(max / 2 / 1024) * 1024, max].map((v) => h('span', { style: { left: `${((v - 1024) / (max - 1024)) * 100}%` } }, fmt.mb(v)));
      clear(
        ramCard,
        h('div.card-head', icon('memory'), h('h2.grow', 'Pamięć RAM'), h('span.dim', { style: { fontSize: '12px' } }, 'automatycznie'), autoToggle),
        h('div.ram', h('div.grow', input, h('div.ram-scale', marks)), value),
        warn,
      );
      upd();
    }

    function presetGrid(list, current, onPick, cols = 2) {
      return h(
        `div.grid.g${cols}`,
        { style: { gap: '10px' } },
        list.map((p) => h(`button.preset${p.value === current ? '.on' : ''}${p.off ? '.off' : ''}`, { onclick: () => onPick(p.value) }, h('b', icon(p.icon), p.title, p.tag ? HS.chip(p.tag, p.off ? 'warn' : 'accent') : null), h('small', p.text), p.limit ? h('small.preset-limit', icon('gauge'), p.limit) : null)),
      );
    }

    function drawJvm() {
      const i = inst();
      const current = i.jvmPreset ?? state.settings.jvmPreset ?? 'recommended';
      const java = info.java;
      const rec = info.recommendation.jvmPreset;
      // ZGC without generational mode (before Java 21) would stutter – there the launcher starts the tuned G1 instead.
      const list = JVM.map((p) => {
        if (p.value === 'zgc' && !java.zgc) return { ...p, off: true, tag: `Wymaga Javy 21`, text: `Dostępne od Minecrafta 1.20.5. W tej instancji (Java ${java.major}) launcher użyje flag zalecanych.` };
        return { ...p, tag: p.value === rec ? 'Zalecane' : null };
      });
      const shown = current === 'custom' ? null : current;
      clear(
        jvmCard,
        h('div.card-head', icon('java'), h('h2.grow', 'Flagi Javy'), HS.chip(`Java ${java.major}`, 'accent'), shown ? h('button.btn.sm', { onclick: () => flagsDialog(info, shown === 'zgc' && !java.zgc ? 'recommended' : shown) }, icon('list'), 'Pokaż flagi') : null),
        presetGrid(list, current, async (v) => {
          await attempt(() => api.instances.update(i.id, { jvmPreset: v }));
          await state.refreshInstances();
          drawJvm();
        }),
        h(
          'p.hint',
          { style: { marginTop: '10px' } },
          java.own
            ? `Ta instancja używa własnej Javy ${java.major} – flagi są dobrane właśnie do niej.`
            : `Ta instancja ${java.known ? 'działa' : 'będzie działać'} na Javie ${java.major} – launcher sam ją pobiera i dobiera do niej flagi${java.major >= 25 ? ' (w Javie 25 także mniejsze obiekty w pamięci)' : ''}.`,
        ),
      );
    }

    /** Writes a graphics preset into the instance (and marks it in the card). → true when it was set. */
    async function applyGfx(key) {
      const i = inst();
      if (state.running.get(i.id) === 'running') HS.toast('warning', 'Zmiany zobaczysz po ponownym uruchomieniu gry.');
      const res = await attempt(() => api.optimizer.apply(i.id, { mods: false, optionsPreset: key }), `Ustawiono grafikę „${gfxTitle(key)}”.`);
      if (res && info && inst()?.id === i.id) {
        gfx = key;
        drawGfx();
      }
      return Boolean(res);
    }

    function drawGfx() {
      const rec = info.recommendation.optionsPreset;
      const btn = h('button.btn', {}, icon('check'), 'Zastosuj');
      btn.onclick = () => HS.busy(btn, () => applyGfx(gfx));
      clear(
        gfxCard,
        h('div.card-head', icon('palette'), h('h2.grow', 'Ustawienia grafiki'), btn),
        presetGrid(gfxList(info).map((p) => ({ ...p, tag: p.value === rec ? 'Zalecane' : null })), gfx, (v) => ((gfx = v), drawGfx())),
        h('p.hint', { style: { marginTop: '10px' } }, 'Zmienia ustawienia gry tej instancji (odległość renderowania, cienie, cząsteczki, limit FPS, VSync…). Limit FPS launcher dobiera do odświeżania monitora – klatek ponad nie i tak nie widać. Klawisze i reszta zostają.'),
      );
    }

    function drawSys() {
      const i = inst();
      const s = state.settings;
      const win = state.info?.platform === 'win32';
      clear(
        sysCard,
        h('div.card-head', icon('gauge'), h('h2', 'System')),
        h(
          'div.settings',
          setRow('Wysoki priorytet gry', 'System daje grze więcej czasu procesora niż programom w tle. Dla wszystkich instancji.', HS.select(PRIORITY, s.processPriority, (v) => state.setSettings({ processPriority: v })), 'priority'),
          setRow(
            'Priorytet tej instancji',
            `Możesz ustawić inny tylko dla „${i.name}”.`,
            HS.select([{ value: '', label: 'Jak wyżej' }, ...PRIORITY.map((p) => ({ value: p.value, label: p.label.replace(' (zalecany)', '') }))], i.processPriority ?? '', async (v) => {
              await attempt(() => api.instances.update(i.id, { processPriority: v || null }));
              await state.refreshInstances();
            }),
          ),
          win ? setRow('Wydajna karta graficzna', 'Na laptopach wymusza kartę dedykowaną (NVIDIA/AMD) zamiast zintegrowanej.', HS.toggle(s.gpuPreference, (v) => state.setSettings({ gpuPreference: v })), 'gpu') : null,
          gpuHelp(),
          win
            ? setRow(
                'Plan zasilania na czas gry',
                'Gdy grasz na zasilaczu, Windows przechodzi na plan „Wysoka wydajność” – procesor nie zwalnia między klatkami. Po wyjściu z gry wraca Twój plan. Najwięcej daje na komputerach stacjonarnych.',
                HS.toggle(Boolean(s.powerPlan), (v) => state.setSettings({ powerPlan: v })),
                'power',
              )
            : null,
          setRow('Tryb laptopa', 'Na baterii gra dostaje lżejszą grafikę, na zasilaczu wracają Twoje ustawienia – także w otwartej grze. Wyłączony: launcher niczego nie zmienia.', HS.toggle(s.laptopMode !== false, (v) => state.setSettings({ laptopMode: v })), 'laptop'),
          s.laptopMode !== false ? h('div.set-row.laptop-level', { 'data-tour': 'laptop-level' }, h('div.txt', h('b', 'Moc trybu laptopa'), h('small', (LAPTOP.find((l) => l.value === s.laptopLevel) ?? LAPTOP[0]).text)), h('div.ctl', HS.seg(LAPTOP, s.laptopLevel ?? 'light', (v) => state.setSettings({ laptopLevel: v })))) : null,
          setRow('Po uruchomieniu gry', 'Ukryty launcher nie zabiera pamięci ani procesora.', HS.select([{ value: 'hide', label: 'Ukryj do zasobnika' }, { value: 'minimize', label: 'Zminimalizuj' }, { value: 'keep', label: 'Zostaw otwarty' }], s.afterLaunch, (v) => state.setSettings({ afterLaunch: v })), 'after'),
        ),
      );
    }
    /**
     * The card the game drew on last time (Sodium names it in the game's log): a weak one built into the processor
     * while the computer has a fast one is the usual reason for 20–30 FPS on a laptop – here is how to fix it.
     */
    function gpuHelp() {
      const g = info?.gameGpu;
      if (!g?.name) return null;
      if (!g.wrong) return h('div.gpu-seen', icon('check-circle'), h('span.ellipsis', `Ostatnio gra rysowała na: ${g.name}`));
      const win = state.info?.platform === 'win32';
      const copyJava = () => navigator.clipboard?.writeText(g.java).then(() => HS.toast('ok', 'Skopiowano ścieżkę Javy.'), () => HS.toast('err', 'Nie udało się skopiować.'));
      return h(
        'div.gpu-help',
        h('div.gpu-help-head', h('span.gpu-help-icon', icon('warning')), h('div', h('b', 'Gra działa na słabszej karcie graficznej'), h('small', `Ostatnio: ${g.name} – a komputer ma też ${g.strong}.`))),
        h('p', 'To najczęstszy powód 20–30 FPS na laptopie: Windows dał Javie kartę wbudowaną w procesor. Launcher prosi o szybszą przy każdym starcie, ale ustawienie w panelu karty graficznej może z nim wygrać.'),
        win
          ? h(
              'ol',
              h('li', 'Kliknij „Ustawienia grafiki Windows” i dodaj aplikację: Przeglądaj → wklej skopiowaną ścieżkę Javy.'),
              h('li', 'Przy dodanej Javie wybierz „Wysoka wydajność” i zapisz.'),
              h('li', 'Masz Panel sterowania NVIDIA? Zarządzaj ustawieniami 3D → Ustawienia programu → dodaj ten sam plik → „Wysokowydajny procesor NVIDIA”.'),
              h('li', 'Uruchom grę jeszcze raz – launcher sam sprawdzi, na jakiej karcie rysuje.'),
            )
          : h('p', 'Ustaw w systemie szybszą kartę dla Javy i uruchom grę jeszcze raz – launcher sam sprawdzi, na jakiej karcie rysuje.'),
        h(
          'div.gpu-help-btns',
          win ? h('button.btn.primary', { onclick: () => attempt(() => api.app.gpuSettings()) }, icon('monitor'), 'Ustawienia grafiki Windows') : null,
          g.java ? h('button.btn', { onclick: copyJava }, icon('copy'), 'Kopiuj ścieżkę Javy') : null,
        ),
      );
    }
    // (`tour`: the row's name for the Samouczek – views/tour.js points at [data-tour=…])
    const setRow = (title, text, ctl, tour) => h('div.set-row', tour ? { 'data-tour': tour } : null, h('div.txt', h('b', title), h('small', text)), h('div.ctl', ctl));

    let planRun = 0;
    async function drawMods() {
      const i = inst();
      const mine = ++planRun;
      const head = h('div.card-head', icon('bolt'), h('h2.grow', 'Mody wydajnościowe'));
      if (i.loader === 'vanilla') {
        return clear(modsCard, head, HS.empty('puzzle', 'Instancja bez loadera', 'Mody wydajnościowe (Sodium, Lithium…) działają z Fabric, Quilt, Forge i NeoForge. Zmień loader, aby je dodać – zwykle to wyraźnie więcej FPS.', h('button.btn.primary', { onclick: () => HS.editInstance(i) }, icon('pen'), 'Zmień loader')));
      }
      const list = h('div.rows', [1, 2, 3, 4].map(() => h('div.skeleton', { style: { height: '50px' } })));
      const btn = h('button.btn.primary', { 'data-install': 'none', disabled: true }, icon('download'), 'Zainstaluj');
      const check = (label, on, set, title) => h('label.check', { title }, h('input', { type: 'checkbox', 'data-install': 'check', checked: on, disabled: working, onchange: (e) => (set(e.target.checked), drawAuto(), drawMods()) }), label);
      head.append(btn);
      clear(
        modsCard,
        head,
        h(
          'div.row',
          { style: { margin: '-6px 0 12px', gap: '16px' } },
          h('span.hint.grow', info.recommendation.turbo ? 'Twój procesor poradzi sobie z dodatkami Turbo.' : 'Zestaw podstawowy wystarczy na tym komputerze.'),
          check('Turbo', turbo, (v) => (turbo = v), 'Dodatki dla mocnych procesorów: wielowątkowe chunki, szybsze światło'),
          check('z shaderami', shaders, (v) => (shaders = v), 'Dodaje Iris – obsługę shaderów'),
        ),
        list,
      );
      let plan;
      try {
        plan = await api.optimizer.plan(i.id, { turbo, shaders });
      } catch (err) {
        if (mine !== planRun) return undefined;
        return clear(list, HS.empty('warning', 'Brak połączenia z Modrinth', err.message, h('button.btn', { onclick: drawMods }, icon('refresh'), 'Spróbuj ponownie')));
      }
      if (mine !== planRun) return undefined;
      const missing = plan.mods.filter((m) => m.available && !m.installed);
      btn.dataset.install = missing.length ? 'mods' : 'none';
      btn.disabled = working || !missing.length;
      btn.lastChild.textContent = missing.length ? `Zainstaluj (${missing.length})` : 'Komplet';
      btn.onclick = () =>
        install(btn, async () => {
          const res = await attempt(() => api.optimizer.apply(i.id, { mods: true, turbo, shaders }));
          if (!res) return;
          HS.toast('ok', `Zainstalowano: ${res.installed.join(', ') || 'nic nowego'}.`);
          for (const w of res.warnings ?? []) HS.toast('warning', w, 8000);
          await state.refreshInstances();
          drawMods();
        });
      const row = (m) =>
        h(
          `div.mod-check${m.available ? '' : '.na'}`,
          h('span', { style: { color: m.installed ? 'var(--ok)' : 'var(--accent)', display: 'grid', fontSize: '18px' } }, icon(m.installed ? 'check-circle' : m.available ? 'download' : 'x-circle')),
          h('div.grow', h('b', m.name), h('small', m.why)),
          h('span.state', m.installed ? HS.chip('Zainstalowany', 'ok') : m.available ? HS.chip(m.version?.number ? `Dostępny · ${m.version.number}`.slice(0, 26) : 'Dostępny', 'accent') : HS.chip(`Brak dla ${i.mcVersion}`)),
        );
      return clear(
        list,
        TIERS.map((t) => {
          const mods = plan.mods.filter((m) => (m.tier ?? 'core') === t.key);
          if (!mods.length) return null;
          return [h('div.tier-head', h('b', t.title), h('span', t.text), h('span.count', `${mods.filter((m) => m.installed).length}/${mods.filter((m) => m.available).length}`)), mods.map(row)];
        }),
      );
    }

    const picker = HS.instancePicker();
    const instBtn = picker.el;
    const drawInstBtn = picker.draw;

    clear(
      root,
      h(
        'div.page',
        h('div.page-head', h('div', h('h1', HS.pageMark('gauge'), 'Optymalizacja'), h('p', 'Więcej FPS i mniej lagów – dobrane pod Twój komputer i tę instancję.')), h('div.actions', instBtn)),
        sysBox,
        h('div', { style: { height: '14px' } }),
        autoCard,
        h('div', { style: { height: '14px' } }),
        bench.el,
        h('div.grid.g2', { style: { marginTop: '14px', alignItems: 'start' } }, h('div.grid', ramCard, jvmCard, sysCard, shaderCard.el), h('div.grid', modsCard, gfxCard)),
      ),
    );
    load();
    // Another instance, or the same one with another game version, loader or Java → fresh advice and a fresh mod list.
    const key = () => {
      const i = inst();
      return i ? [i.id, i.mcVersion, i.loader, i.javaPath ?? '', i.hammerClient === false ? 'bez-hc' : 'hc'].join('|') : '';
    };
    let shown = key();
    const refresh = () => {
      drawInstBtn();
      if (!inst()) return;
      if (key() !== shown) {
        shown = key();
        load();
      } else if (info) drawSys();
    };
    const offs = [bus.on('settings', refresh), bus.on('instances', refresh)];
    return () => {
      planRun += 1;
      bench.stop();
      shaderCard.stop();
      offs.forEach((f) => f());
    };
  }

  HS.views.optimize = { title: 'Optymalizacja', icon: 'gauge', render };
})();
