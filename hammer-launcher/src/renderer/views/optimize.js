'use strict';
/* Optymalizacja – one-click tuning. On top, always in view: „Szybko” – the one big button, the state of this instance
   (each line opens the section where it is changed), the computer, and what is wrong right now („Kontrola modów”,
   „Przed startem”) with a one-click fix. Under the button two switches that go for every frame there is: „Słaby komp /
   laptop” and „Potato graphics” (main: maxfps.js) – both say what the player loses, and one click gives it all back. Below, one section at a time: Mody FPS (Podstawowe / Turbo / Shadery),
   Ulepszenia gry (optional switches – never part of „Zoptymalizuj wszystko”), Grafika (presets, shaders), Java i pamięć,
   System i laptop, Test FPS (views/benchmark.js). */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  /** The page's sections, in the order of the tabs. */
  const SECTIONS = [
    { key: 'mods', icon: 'bolt', label: 'Mody FPS' },
    { key: 'extras', icon: 'sparkles', label: 'Ulepszenia gry' },
    { key: 'gfx', icon: 'palette', label: 'Grafika' },
    { key: 'java', icon: 'memory', label: 'Java i pamięć' },
    { key: 'system', icon: 'laptop', label: 'System i laptop' },
    { key: 'fps', icon: 'heartbeat', label: 'Test FPS' },
  ];
  /** The open section – kept while the launcher runs, so coming back lands where one left. */
  let section = 'mods';
  const gpuShown = new Set(); // instances whose „weak card” steps were opened by themselves already
  /** The open page's own switch (null while another page is open). */
  let showSection = null;
  /**
   * For the rest of the launcher (the Samouczek, „Zobacz wynik” of an FPS test, „Jak naprawić” of the graphics card):
   * open(key) shows a section – at once on the open page, else when the page opens next.
   */
  let showState = null; // unfolds „Stan tej instancji” on the open page
  HS.optimizeUi = {
    sections: () => SECTIONS.map((s) => s.key),
    section: () => section,
    /** `state`: unfolds „Stan tej instancji” and the computer on top of the page. */
    state: () => showState?.(),
    open(key) {
      if (!SECTIONS.some((s) => s.key === key) || key === section) return;
      section = key;
      showSection?.();
    },
  };

  // Each preset in one plain sentence.
  const JVM = [
    { value: 'recommended', icon: 'gauge', title: 'Zalecane', text: 'Launcher sam wybiera sposób sprzątania pamięci pod Twój komputer i wersję gry. Najlepszy wybór dla każdego.' },
    { value: 'zgc', icon: 'bolt', title: 'ZGC', text: 'Sprząta pamięć w tle, a gra rysuje dalej – bez przycięć przy locie i wczytywaniu terenu. Od 6 wątków procesora.' },
    { value: 'g1', icon: 'clock', title: 'G1GC', text: 'Sprząta pamięć w krótkich przerwach. Lżejszy dla słabszego procesora i małej pamięci.' },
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
    { key: 'weak', title: 'Słaby komp / laptop', text: 'Tylko z tym trybem – kosztuje ostrość obrazu.' },
    { key: 'shaders', title: 'Shadery', text: 'Ładniejsza grafika kosztem FPS.' },
  ];
  const jvmTitle = (v) => JVM.find((j) => j.value === v)?.title ?? v;
  /** The same in one word, for „Stan tej instancji”. */
  const JVM_SHORT = { recommended: 'Zalecane', zgc: 'ZGC', g1: 'G1GC', vanilla: 'Mojang', custom: 'Własne' };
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

  /**
   * The window after "Zoptymalizuj wszystko": what exactly was done and why – every mod that went in with its reason,
   * memory, flags, graphics, priority, and what still needs a look (mods that fight each other, things that would
   * spoil a start). `show(key)` opens a section of the page, `toNotes()` scrolls to „Do sprawdzenia”.
   */
  function summaryDialog(instance, res, { show, toNotes } = {}) {
    const s = res.summary ?? {};
    const line = (ic, title, text, kind = 'ok') => h('div.why-item', h(`span.why-icon.${kind}`, icon(ic)), h('div', h('b', title), typeof text === 'string' ? h('p', text) : text ?? null));
    const mods = s.mods;
    const added = mods?.added ?? [];
    const count = mods?.installed?.length ?? 0;
    const libs = Math.max(0, count - added.length); // what the mods need (Fabric API, Cloth Config…) came along
    const conflicts = s.health?.conflicts ?? [];
    const warnings = (s.health?.warnings ?? []).filter((w) => w.level === 'warning');
    const m = HS.modal({
      title: 'Gotowe – instancja zoptymalizowana',
      icon: 'check-circle',
      body: h(
        'div.why',
        h('p.muted', `Oto, co launcher zrobił dla „${instance.name}” – i po co:`),
        mods
          ? line(
              'bolt',
              count ? `Mody wydajnościowe: dodano ${count}${s.turbo ? ' (z dodatkami Turbo)' : ''}` : 'Mody wydajnościowe: komplet',
              h(
                'div',
                added.length ? h('ul.opt-added', added.map((a) => h('li', h('b', a.name), h('span', a.why)))) : count ? h('p', `${mods.installed.join(', ')}.`) : h('p', 'Wszystkie pasujące mody były już zainstalowane.'),
                added.length && libs ? h('p', `Do tego biblioteki, których te mody potrzebują: ${libs}.`) : null,
                mods.missing?.length ? h('p.opt-late', h('b', `Czekają na wersję dla Minecrafta ${instance.mcVersion}: ${mods.missing.join(', ')}. `), 'To nie błąd – gra działa bez tego, a launcher sam to doda, gdy wyjdzie.') : null,
                mods.failed?.length ? h('p', `Nie udało się pobrać: ${mods.failed.join(', ')}. Kliknij „Zainstaluj” w sekcji „Mody FPS”, żeby spróbować jeszcze raz.`) : null,
              ),
            )
          : null,
        line('memory', `Pamięć RAM: ${fmt.mb(s.memoryMb)}`, s.memoryAuto ? `Dobierana automatycznie do komputera i liczby modów przy każdym starcie${s.modCount ? ` (teraz ${fmt.count(s.modCount, 'mod', 'mody', 'modów')})` : ''}.` : 'Ustawiona ręcznie – launcher jej nie zmienia.'),
        line('java', `Flagi Javy: ${jvmTitle(s.jvmPreset)}`, `Dobrane do Javy ${s.javaMajor}, na której działa ta instancja, i do ${fmt.mb(s.memoryMb)} pamięci.`),
        s.optionsPreset
          ? line(
              'palette',
              s.optionsPreset.maxFps ? `Grafika: ${s.optionsPreset.label} (${limitText(s.optionsPreset.maxFps, s.optionsPreset.vsync)})` : `Grafika: ${s.optionsPreset.label}`,
              s.optionsPreset.later ? 'Launcher zapisze ją, gdy zamkniesz grę – włączona gra nadpisałaby ustawienia przy wyjściu.' : 'Zapisana w ustawieniach gry tej instancji – klawisze i reszta ustawień zostały bez zmian.',
            )
          : null,
        line('gauge', `Priorytet gry: ${priorityLabel(s.priority)}`, 'System daje grze pierwszeństwo przed programami w tle.'),
        (res.warnings ?? []).map((w) => h('div.why-item', h('span.why-icon.warn', icon('warning')), h('div', h('p', w)))),
        conflicts.length
          ? line('warning', `Kontrola modów: do naprawy ${conflicts.length}`, h('div', h('ul.opt-added', conflicts.map((c) => h('li', h('b', c.title)))), h('button.btn.sm.primary.opt-go', { type: 'button', onclick: () => (m.close(), toNotes?.()) }, icon('wrench'), 'Pokaż i napraw')), 'warn')
          : s.health && mods
            ? line('shield', 'Kontrola modów: bez problemów', 'Żadne mody w tej instancji się nie gryzą.')
            : null,
        warnings.length ? line('warning', `Przed startem: ${warnings[0].title}`, h('div', h('p', warnings[0].text), h('button.btn.sm.opt-go', { type: 'button', onclick: () => (m.close(), toNotes?.()) }, icon('eye'), 'Zobacz')), 'warn') : null,
        h('p.hint', { style: { marginTop: '4px' } }, state.running.has(instance.id) ? 'Gra jest teraz włączona – zmiany zobaczysz po jej ponownym uruchomieniu.' : 'Zmiany zadziałają przy następnym uruchomieniu gry. Chcesz zobaczyć, ile dały? Zrób Test FPS przed zmianami i po nich.'),
      ),
      foot: [
        h('button.btn.ghost', { onclick: () => m.close() }, 'Zamknij'),
        show ? h('button.btn', { onclick: () => (m.close(), show('fps')) }, icon('heartbeat'), 'Test FPS') : null,
        h('button.btn.primary', { disabled: state.running.has(instance.id), onclick: () => (m.close(), HS.play(instance.id)) }, icon('play'), 'Graj'),
      ],
    });
  }

  /** After „Słaby komp / laptop” went on: what it set, line by line, what that costs, and that it all goes back. */
  function weakDialog(instance, res) {
    const s = res.summary ?? {};
    const line = (ic, title, text, kind = 'ok') => h('div.why-item', h(`span.why-icon.${kind}`, icon(ic)), h('div', h('b', title), typeof text === 'string' ? h('p', text) : text ?? null));
    const mods = s.mods;
    const added = [...(mods?.added ?? []), ...(mods?.switchedOn ?? []).map((m) => ({ name: m.name, why: 'Włączony z powrotem – był tu już wcześniej.' }))];
    const conflicts = s.health?.conflicts ?? [];
    const m = HS.modal({
      title: 'Tryb „Słaby komp / laptop” włączony',
      icon: 'rocket',
      body: h(
        'div.why',
        h('p.muted', `Oto, co launcher ustawił w „${instance.name}”. Twoje poprzednie ustawienia są zapisane – wrócisz do nich jednym kliknięciem.`),
        mods
          ? line(
              'bolt',
              added.length ? `Mody pod FPS: dodano ${added.length}` : 'Mody pod FPS: komplet',
              h(
                'div',
                added.length ? h('ul.opt-added', added.map((a) => h('li', h('b', a.name), h('span', a.why)))) : h('p', mods.failed?.length || (res.warnings ?? []).length ? 'Nic nowego nie doszło.' : 'Wszystkie pasujące mody były już zainstalowane.'),
                mods.leftOut?.length ? h('p', `Pominięte, bo Twój procesor ma za mało wątków: ${mods.leftOut.join(', ')}.`) : null,
                mods.failed?.length ? h('p', `Nie udało się pobrać: ${mods.failed.join(', ')}. Kliknij „Dobierz jeszcze raz”, żeby spróbować ponownie.`) : null,
              ),
            )
          : line('puzzle', 'Bez modów', 'Ta instancja nie ma loadera, więc zmieniła się tylko grafika, pamięć i priorytet. Z Fabric zyskasz dużo więcej.', 'warn'),
        line('palette', 'Grafika: najniższa, bez limitu FPS', 'Zasięg widzenia 4 chunki, bez VSync, cieni, chmur, wygładzania światła i prawie bez cząsteczek.'),
        s.renderScale ? line('monitor', `Świat w ${Math.round(s.renderScale * 100)}% rozdzielczości`, 'Karta graficzna ma mniej pikseli do policzenia. HUD, ekwipunek i napisy zostają ostre.') : null,
        line('memory', `Pamięć RAM: ${fmt.mb(s.memoryMb)}`, 'Tyle wystarczy przy krótkim zasięgu widzenia, a reszta zostaje dla systemu.'),
        line('gauge', 'Priorytet gry: wysoki', 'System daje grze pierwszeństwo przed programami w tle. Na laptopie z dwiema kartami gra dostaje mocniejszą.'),
        s.turboMode ? line('hammer', 'Hammer Client: Tryb turbo', 'Dalekie rzeczy nie są rysowane, ciężkie efekty są wyłączone, a tekstury stoją w miejscu.') : null,
        s.shaders ? line('sun', 'Shadery wyłączone', 'Paczka i jej ustawienia zostały – wrócą razem z resztą.') : null,
        s.extrasOff?.length ? line('sparkles', `Ulepszenia gry na przerwie: ${s.extrasOff.join(', ')}`, 'Te dodatki zabierają FPS. Wrócą razem z resztą.') : null,
        (res.warnings ?? []).map((w) => h('div.why-item', h('span.why-icon.warn', icon('warning')), h('div', h('p', w)))),
        conflicts.length ? line('warning', `Kontrola modów: do naprawy ${conflicts.length}`, h('ul.opt-added', conflicts.map((c) => h('li', h('b', c.title)))), 'warn') : null,
        h('p.hint', { style: { marginTop: '4px' } }, 'Świat widać tylko z bliska i obraz jest brzydszy – to cena tego trybu. Każde ustawienie zmienisz też sam w grze: launcher tego nie nadpisze.'),
      ),
      foot: [h('button.btn.ghost', { onclick: () => m.close() }, 'Zamknij'), h('button.btn.primary', { onclick: () => (m.close(), HS.play(instance.id)) }, icon('play'), 'Graj')],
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
      return bus.calm('instances', () => state.instance && HS.refreshView());
    }
    const sysBox = h('div.sys', [1, 2, 3, 4].map(() => h('div.skeleton', { style: { height: '54px' } })));
    const autoBox = h('div.opt-auto');
    const boostBox = h('div.opt-boosts');
    const stateBox = h('div.opt-state');
    // „Stan tej instancji” and the computer: one line with six small lights – a click unfolds all of it
    const lights = h('span.opt-lights', { 'aria-hidden': 'true' });
    const stateText = h('span.opt-more-text');
    const more = h('details.opt-more.glass-soft', { open: HS.remember('optimize.more') === true, ontoggle: () => HS.remember('optimize.more', more.open) }, h('summary', icon('check-circle'), h('b', 'Stan tej instancji i komputer'), lights, stateText, icon('chevron-down')), stateBox, sysBox);
    showState = () => (more.open = true);
    const notesBox = h('div.opt-notes-host');
    const failBox = h('div.opt-fail'); // what stands here alone when the computer could not be looked at (.opt-page.failed)
    let page = null;
    const tabsBox = h('div.opt-tabs', { role: 'tablist', 'aria-label': 'Sekcje optymalizacji' });
    const host = h('div.opt-section', { role: 'tabpanel' });
    const ramCard = h('section.card');
    const jvmCard = h('section.card');
    const modsCard = h('section.card');
    const extrasCard = h('section.card');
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
    let modPlan = null; // the last plan of the performance mods (for „Stan tej instancji”)

    const inst = () => state.instance;
    const starters = () => root.querySelectorAll('[data-install]');
    /** „Zoptymalizuj wszystko”, „Zainstaluj” and every switch of „Ulepszenia gry”: one at a time – the others wait. */
    function install(btn, work) {
      if (working) return null;
      working = true;
      for (const el of starters()) el.disabled = true;
      return HS.busy(btn, work).finally(() => {
        working = false;
        for (const el of starters()) el.disabled = el.dataset.install === 'none';
      });
    }

    /* ── the sections: one at a time under the tabs ── */
    const SECTION_CARDS = {
      mods: () => [modsCard],
      extras: () => [extrasCard],
      gfx: () => [h('div.grid.g2.opt-pair', gfxCard, shaderCard.el)],
      java: () => [h('div.grid.g2.opt-pair', ramCard, jvmCard)],
      system: () => [sysCard],
      fps: () => [bench.el, HS.netTestUi.card()],
    };
    function drawTabs() {
      const missing = modPlan?.mods.filter((m) => m.available && !m.installed).length ?? 0;
      const extrasOn = extrasPlan?.groups.reduce((n, g) => n + g.mods.filter((m) => m.on).length, 0) ?? 0;
      const badge = { mods: missing ? String(missing) : null, extras: extrasOn ? String(extrasOn) : null };
      clear(
        tabsBox,
        SECTIONS.map((s) =>
          h(`button.opt-tab${s.key === section ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(s.key === section), 'data-section': s.key, onclick: () => HS.optimizeUi.open(s.key) }, icon(s.icon), h('span', s.label), badge[s.key] ? h(`i${s.key === 'mods' ? '.todo' : ''}`, badge[s.key]) : null),
        ),
      );
    }
    function drawSection() {
      drawTabs();
      clear(host, SECTION_CARDS[section]());
      host.dataset.section = section;
      if (section === 'extras') drawExtras();
    }
    showSection = drawSection;
    /** Opens a section and brings its top into view (the state tiles, the report's buttons). */
    function goTo(key) {
      HS.optimizeUi.open(key);
      requestAnimationFrame(() => tabsBox.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    const toNotes = () => requestAnimationFrame(() => notesBox.scrollIntoView({ block: 'center', behavior: 'smooth' }));

    async function load() {
      const above = Promise.allSettled([bench.load(), shaderCard.load()]);
      const asked = inst().id;
      try {
        const got = await api.optimizer.info(asked);
        if (inst()?.id !== asked) return; // (another instance was picked meanwhile: its own answer is on the way)
        info = got;
      } catch (err) {
        if (inst()?.id !== asked) return;
        // Not empty cards for ever: what went wrong and a way to try again, in the place of all that needs the answer.
        page.classList.add('failed');
        clear(failBox, h('div.card', HS.empty('warning', 'Nie udało się wczytać danych o komputerze', err.message, h('button.btn', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => load()) }, icon('refresh'), 'Spróbuj ponownie'))));
        return;
      }
      page.classList.remove('failed');
      clear(failBox);
      gfx = info.recommendation.optionsPreset;
      drawTiles();
      drawAuto();
      drawBoosts();
      drawState();
      drawNotes();
      drawRam();
      drawJvm();
      drawGfx();
      drawSys();
      drawMods();
      if (section === 'extras') drawExtras();
      // The game drew on the weak card: nothing else on this page matters as much, so the first look at such an
      // instance opens „System i laptop” with the steps (once per instance while the launcher runs).
      if (info.gameGpu?.wrong && !gpuShown.has(inst().id)) {
        gpuShown.add(inst().id);
        HS.optimizeUi.open('system');
      }
      // Opened from the note „Gra działa na słabszej karcie”: straight to the steps.
      if (HS.optimizeFocus === 'gpu') {
        HS.optimizeFocus = null;
        HS.optimizeUi.open('system');
        const steps = sysCard.querySelector('.gpu-help') ?? sysCard.querySelector('[data-tour="gpu"]');
        steps?.scrollIntoView({ block: 'center' });
        // Cards that fill in a moment later can push it down: once they are there, centre it again – unless the
        // player has already scrolled or clicked somewhere.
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
    /** „Twój komputer”: memory, processor, graphics card and how many mods the instance has. */
    function drawTiles() {
      const s = info.system;
      clear(
        sysBox,
        sysTile('memory', fmt.gb(s.totalMem, 0), `RAM · wolne ${fmt.gb(s.freeMem)}`),
        sysTile('cpu', `${s.cpuCores} ${fmt.plural(s.cpuCores, 'wątek', 'wątki', 'wątków')}`, s.cpuModel),
        sysTile('monitor', gpuName(s.gpu) ?? 'Karta graficzna', [s.gpu ? 'Karta graficzna' : 'nie rozpoznano', s.refreshHz ? `${s.refreshHz} Hz` : null].filter(Boolean).join(' · ')),
        sysTile('puzzle', fmt.count(info.modCount, 'mod', 'mody', 'modów'), `w „${inst().name}”`),
      );
    }

    function drawAuto() {
      const i = inst();
      const r = info.recommendation;
      const modded = i.loader !== 'vanilla';
      const btn = h('button.go', { type: 'button', 'data-install': 'all', disabled: working }, icon('magic'), 'Zoptymalizuj wszystko');
      const go = () =>
        install(btn, async () => {
          if (info.boost?.weak.on && !(await attempt(() => api.optimizer.boost(i.id, { weak: false })))) return;
          const res = await attempt(() => api.optimizer.apply(i.id, { mods: modded, turbo, shaders, optionsPreset: r.optionsPreset, memoryMb: null, jvmPreset: r.jvmPreset }));
          if (!res) return;
          await state.refreshInstances();
          await load();
          // (the instance that was optimised – another one may have been picked while this was working)
          summaryDialog(state.instances.find((x) => x.id === i.id) ?? i, res, { show: goTo, toNotes });
        });
      // With „Słaby komp / laptop” on, the usual advice for this computer takes its place – not without asking.
      btn.onclick = async () => {
        if (info.boost?.weak.on && !(await HS.confirmDialog({ title: 'Wyłączyć tryb „Słaby komp / laptop”?', text: 'Launcher dobierze zwykłe ustawienia dla Twojego komputera, a ten tryb się wyłączy.', confirm: 'Dobierz zwykłe' }))) return;
        go();
      };
      /** One thing the button will set, as it is for this computer. */
      const sets = (ic, what, value) => h('div.auto-set', icon(ic), h('span', h('small', what), h('b', value)));
      clear(
        autoBox,
        h(
          'div.auto',
          h('div.auto-head', h('span.overline', 'Jeden przycisk robi wszystko'), h('h2', 'Jedno kliknięcie – więcej FPS')),
          h('p.muted', 'Dobrane do Twojego komputera i do tej instancji:'),
          h(
            'div.auto-sets',
            sets('memory', 'Pamięć dla gry', fmt.mb(r.memoryMb)),
            sets('java', 'Flagi Javy', jvmTitle(r.jvmPreset)),
            sets('palette', 'Grafika', gfxTitle(r.optionsPreset)),
            modded ? sets('bolt', 'Mody FPS', turbo ? 'z dodatkami Turbo' : 'sprawdzony zestaw') : null,
          ),
          h('div.auto-acts', btn, h('button.glass-btn', { type: 'button', onclick: () => whyDialog(info) }, icon('info'), 'Dlaczego?')),
        ),
      );
    }

    /**
     * „Słaby komp / laptop” (a button: it installs mods and sets everything at once) and „Potato graphics” (a switch).
     * Both say in a line or two what happens and what the player loses; no FPS numbers – those come from the FPS test.
     */
    function drawBoosts() {
      const i = inst();
      const b = info.boost;
      if (!b) return clear(boostBox);
      const after = async () => {
        await state.refreshInstances();
        await load();
      };
      const turnOn = (btn) =>
        install(btn, async () => {
          const res = await attempt(() => api.optimizer.boost(i.id, { weak: true }));
          if (!res) return;
          await after();
          weakDialog(state.instances.find((x) => x.id === i.id) ?? i, res);
        });
      const turnOff = (btn) =>
        install(btn, async () => {
          const res = await attempt(() => api.optimizer.boost(i.id, { weak: false }));
          if (!res) return;
          const u = res.undo ?? {};
          HS.toast('ok', u.modsOff?.length ? `Wróciły Twoje poprzednie ustawienia. Mody, które dodał ten tryb (${u.modsOff.length}), są wyłączone – znajdziesz je w Mody → Zainstalowane.` : 'Wróciły Twoje poprzednie ustawienia.', 9000);
          for (const p of u.problems ?? []) HS.toast('warning', p, 9000);
          await after();
        });
      const weakBtn = b.weak.on ? h('button.btn', { type: 'button', 'data-install': 'weak', disabled: working }, icon('undo'), 'Wróć do poprzednich ustawień') : h('button.btn.primary', { type: 'button', 'data-install': 'weak', disabled: working }, icon('rocket'), 'Włącz tryb');
      weakBtn.onclick = () => (b.weak.on ? turnOff(weakBtn) : turnOn(weakBtn));
      const again = b.weak.on ? h('button.btn.ghost', { type: 'button', 'data-install': 'weak', disabled: working, title: 'Pobiera mody, których jeszcze nie ma – Twoje własne zmiany zostają' }, icon('refresh'), 'Dobierz jeszcze raz') : null;
      if (again) again.onclick = () => turnOn(again);
      const potato = HS.toggle(b.potato.on, (v) => {
        const input = potato.querySelector('input');
        const run = install(null, async () => {
          const res = await attempt(() => api.optimizer.boost(i.id, { potato: v }));
          if (!res) return void (input.checked = !v);
          HS.toast('ok', !v ? 'Potato graphics wyłączone – wróciły zwykłe tekstury i ustawienia.' : res.potatoLater ? 'Potato graphics włączone – launcher zrobi tekstury przy pierwszym starcie gry.' : 'Potato graphics włączone – smacznego!');
          await after();
        });
        if (!run) input.checked = !v;
      });
      potato.querySelector('input').dataset.install = 'potato';
      potato.querySelector('input').disabled = working;
      potato.querySelector('input').setAttribute('aria-label', 'Potato graphics');
      return clear(
        boostBox,
        h(
          `section.opt-boost.weak${b.weak.on ? '.on' : ''}`,
          { 'data-tour': 'weak' },
          h('span.opt-boost-icon', icon('laptop')),
          h(
            'div.opt-boost-txt',
            h('b', 'Słaby komp / laptop', b.weak.on ? HS.chip('Włączony', 'ok') : b.advised ? HS.chip('Dobre dla tego komputera', 'accent') : null),
            h('p', b.weak.on ? (b.weak.graphics === 'own' ? 'Działa, ale grafikę wybrałeś sam – mody, pamięć i priorytet są z trybu. Twoje poprzednie ustawienia są zapisane.' : 'Wszystko idzie pod najwyższy FPS. Twoje poprzednie ustawienia są zapisane i wrócą jednym kliknięciem.') : 'Wszystko pod najwyższy FPS: komplet modów, najniższa grafika i gra przed innymi programami. Tracisz ładny obraz i daleki widok – świat widać na 4 chunki.'),
          ),
          h('div.opt-boost-acts', again, weakBtn),
        ),
        h(
          `section.opt-boost.potato${b.potato.on ? '.on' : ''}`,
          { 'data-tour': 'potato' },
          h('span.opt-boost-icon.pic', h('img', { src: 'assets/potato.png', alt: '', draggable: 'false' })),
          h('div.opt-boost-txt', h('b', 'Potato graphics', b.potato.on ? HS.chip('Włączone', 'ok') : null), h('p', 'Tekstury z kilku pikseli i nic się nie rusza, więc jest mniej do rysowania. Gra wygląda jak ziemniak – napisy i HUD zostają ostre.')),
          h('div.opt-boost-acts', potato),
        ),
        b.tunes ? tuneRow(i) : null,
      );
    }

    /** „Dostrój do mojego komputera”: the game tries its settings on this computer and keeps what really helps (views/tuning.js). */
    function tuneRow(i) {
      const t = info.tuned;
      const on = t && !t.undone && Object.keys(t.now).length > 0;
      const go = h('button.btn.primary', { type: 'button', disabled: working || state.running.has(i.id) }, icon('play'), on ? 'Jeszcze raz' : 'Dostrój');
      go.onclick = () => HS.busy(go, () => HS.tuneUi.ask(i));
      const back = on ? h('button.btn.ghost', { type: 'button', disabled: state.running.has(i.id) }, icon('undo'), 'Cofnij') : null;
      if (back) back.onclick = () => HS.busy(back, () => HS.tuneUi.undo(i));
      return h(
        `section.opt-boost.tune${on ? '.on' : ''}`,
        { 'data-tour': 'tune' },
        h('span.opt-boost-icon', icon('gauge')),
        h(
          'div.opt-boost-txt',
          h('b', 'Dostrój do mojego komputera', on ? HS.chip(`${fmt.fps(Math.round(t.before[0]))} → ${fmt.fps(Math.round(t.after[0]))} FPS`, 'ok') : null),
          h('p', on && t.worldName ? `Sprawdzone na tym komputerze w świecie „${t.worldName}”. Zmienione jest tylko to, co naprawdę dało klatki.` : on ? 'Sprawdzone na tym komputerze. Zmienione jest tylko to, co naprawdę dało klatki.' : 'Gra sama sprawdza po kolei, co na tym komputerze naprawdę daje klatki, i zmienia tylko to. Na koniec widzisz, ile było i ile jest.'),
        ),
        h('div.opt-boost-acts', back, go),
      );
    }

    /**
     * „Stan tej instancji”: six short lines – what is set now. A click opens the section where it is changed
     * (the two checks scroll to „Do sprawdzenia”).
     */
    function drawState() {
      if (!info) return;
      const i = inst();
      const tile = (kind, ic, label, value, onclick, title) => h(`button.opt-stat.${kind}`, { type: 'button', onclick, title: title ?? null }, h('span.opt-stat-icon', icon(ic)), h('span.opt-stat-txt', h('small', label), h('b.ellipsis', value)));
      const cur = info.current ?? {};
      const mods = (() => {
        if (i.loader === 'vanilla') return ['idle', 'Bez loadera'];
        if (!modPlan) return ['idle', 'Sprawdzam…'];
        const can = modPlan.mods.filter((m) => m.available && (m.tier ?? 'core') === 'core');
        const have = can.filter((m) => m.installed).length;
        return have >= can.length ? ['ok', 'Komplet'] : ['todo', `${have} z ${can.length}`];
      })();
      const boost = info.boost ?? {};
      const gfxNow = boost.potato?.on ? ['ok', 'Potato', 'Włączone Potato graphics – Twoje ustawienia są zapisane'] : boost.weak?.on && boost.weak.graphics === 'mode' ? ['ok', 'Najniższa', 'Ustawił ją tryb „Słaby komp / laptop” – Twoje ustawienia są zapisane'] : cur.graphics ? ['ok', gfxTitle(cur.graphics), 'Zestaw ustawień grafiki tej instancji'] : cur.untouched ? ['todo', 'Domyślna', 'Ustawienia grafiki prosto z gry – nikt ich jeszcze nie dobrał do komputera'] : ['ok', 'Własna', 'Twoje własne ustawienia grafiki – launcher ich nie rusza'];
      const auto = i.memoryMb == null && state.settings.memoryMb == null;
      const modeRam = Boolean(info.boost?.weak.on) && i.memoryMb != null && i.memoryMb === info.boost.memoryMb; // set by „Słaby komp / laptop”
      const jvmNow = i.jvmPreset ?? state.settings.jvmPreset ?? 'recommended';
      const conflicts = info.health?.conflicts ?? [];
      const warnings = (info.health?.warnings ?? []).filter((w) => w.level === 'warning');
      const notes = (info.health?.warnings ?? []).length;
      const kinds = [mods[0], gfxNow[0], 'ok', 'ok', conflicts.length ? 'bad' : 'ok', warnings.length ? 'warn' : 'ok'];
      const good = kinds.filter((k) => k === 'ok' || k === 'idle').length;
      clear(lights, kinds.map((k) => h(`i.${k}`)));
      stateText.textContent = good === kinds.length ? 'Wszystko w porządku' : `W porządku: ${good} z ${kinds.length}`;
      clear(
        stateBox,
        h('div.opt-state-head', h('b', 'Stan tej instancji'), h('span', `„${i.name}” · Minecraft ${i.mcVersion}`), i.loader === 'vanilla' ? null : h('div.grow.opt-scan', HS.modScanUi.button(inst, '.sm'))),
        h(
          'div.opt-stats',
          tile(mods[0], 'bolt', 'Mody FPS', mods[1], () => goTo('mods'), 'Mody wydajnościowe z zestawu podstawowego'),
          tile(gfxNow[0], 'palette', 'Grafika', gfxNow[1], () => goTo('gfx'), gfxNow[2]),
          tile('ok', 'memory', 'Pamięć', `${fmt.mb(info.jvm.memoryMb)} · ${auto ? 'auto' : modeRam ? 'z trybu' : 'ręcznie'}`, () => goTo('java'), auto ? 'Launcher dobiera pamięć gry do komputera i liczby modów' : modeRam ? 'Pamięć dobrana przez tryb „Słaby komp / laptop”' : 'Pamięć gry ustawiona ręcznie'),
          tile('ok', 'java', 'Flagi Javy', JVM_SHORT[jvmNow === 'zgc' ? (info.jvm.zgcRuns ?? 'zgc') : jvmNow] ?? jvmNow, () => goTo('java'), `Java ${info.java.major}`),
          tile(conflicts.length ? 'bad' : 'ok', 'shield', 'Kontrola modów', i.loader === 'vanilla' ? 'Bez modów' : conflicts.length ? `Napraw: ${conflicts.length}` : 'W porządku', conflicts.length ? toNotes : () => goTo('mods'), 'Czy mody w tej instancji się nie gryzą'),
          tile(warnings.length ? 'warn' : 'ok', 'play', 'Przed startem', warnings.length ? `Uwagi: ${warnings.length}` : notes ? `Rady: ${notes}` : 'Wszystko gra', notes ? toNotes : () => goTo('system'), 'Co może zepsuć najbliższy start gry: pamięć, dysk, zasięg widzenia, paczki tekstur'),
        ),
      );
    }

    /**
     * „Do sprawdzenia”: mods that fight each other (one click switches the extra one off) and what would spoil the
     * next start (too little free memory, a full disk, a view distance or a resource pack beyond the card).
     */
    function drawNotes() {
      const i = inst();
      const conflicts = info?.health?.conflicts ?? [];
      const warnings = info?.health?.warnings ?? [];
      if (!conflicts.length && !warnings.length) return clear(notesBox);
      const after = async () => {
        await state.refreshInstances();
        await load();
      };
      const fixMods = (btn, keys) =>
        install(btn, async () => {
          const res = await attempt(() => api.optimizer.apply(i.id, { fix: keys }));
          if (!res) return;
          const names = (res.fixed ?? []).flatMap((f) => f.names);
          HS.toast('ok', names.length ? `Wyłączono: ${names.join(', ')}. Włączysz je z powrotem w Mody → Zainstalowane.` : 'Nie było już czego naprawiać.', 8000);
          await after();
        });
      const fixWarning = (btn, w) =>
        HS.busy(btn, async () => {
          const done = w.fix.kind === 'memory' ? await attempt(() => api.instances.update(i.id, { memoryMb: w.fix.value }), `Pamięć gry: ${fmt.mb(w.fix.value)}.`) : await attempt(() => api.gameOptions.write(i.id, { renderDistance: w.fix.value }), `Zasięg widzenia: ${w.fix.value}.`);
          if (done) await after();
        });
      const note = (kind, ic, title, text, extra, action) => h(`div.opt-note.${kind}`, h('span.opt-note-icon', icon(ic)), h('div.opt-note-txt', h('b', title), h('p', text), extra ?? null), action ?? null);
      const all = conflicts.length > 1 ? h('button.btn.sm.primary', { type: 'button', 'data-install': 'fix' }, icon('wrench'), `Napraw wszystko (${conflicts.length})`) : null;
      if (all) all.onclick = () => fixMods(all, ['*']);
      return clear(
        notesBox,
        h(
          'section.card.opt-notes',
          h('div.card-head', icon('shield'), h('h2.grow', 'Do sprawdzenia'), all),
          conflicts.length ? h('div.tier-head', h('b', 'Kontrola modów'), h('span', 'Mody, które się gryzą albo robią to samo. Naprawa tylko wyłącza plik – nic nie znika.')) : null,
          conflicts.map((c) => {
            const btn = h('button.btn.sm.primary', { type: 'button', 'data-install': 'fix', disabled: working }, icon('wrench'), c.action ?? 'Napraw');
            btn.onclick = () => fixMods(btn, [c.key]);
            return note(c.level === 'error' ? 'bad' : 'warn', c.level === 'error' ? 'x-circle' : 'warning', c.title, c.text, h('small', { 'data-no-i18n': '' }, c.off.join(', ')), btn);
          }),
          warnings.length ? h('div.tier-head', h('b', 'Przed startem'), h('span', 'Co może zepsuć najbliższą grę na tym komputerze.')) : null,
          warnings.map((w) => {
            const btn = w.fix ? h('button.btn.sm', { type: 'button' }, icon('check'), w.fix.label) : null;
            if (btn) btn.onclick = () => fixWarning(btn, w);
            return note(w.level === 'warning' ? 'warn' : 'info', w.level === 'warning' ? 'warning' : 'info', w.title, w.text, null, btn);
          }),
        ),
      );
    }

    function drawRam() {
      const i = inst();
      const total = info.system.totalMem / 1024 ** 2;
      const max = Math.max(2048, Math.min(32768, Math.floor((total * 0.8) / 512) * 512));
      const rec = info.boost?.weak.on ? info.boost.memoryMb : info.recommendation.memoryMb; // („Słaby komp / laptop” needs less)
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
      // (not saved: the card is drawn again from what holds)
      const write = async (memoryMb) => ((await attempt(() => api.instances.update(i.id, { memoryMb }))) ? state.refreshInstances() : inst()?.id === i.id && drawRam());
      const save = HS.debounce(() => write(Number(input.value)), 400);
      input.addEventListener('input', () => {
        upd();
        if (autoToggle.querySelector('input').checked) autoToggle.querySelector('input').click();
        else save();
      });
      const autoToggle = HS.toggle(auto, (v) => {
        const wanted = Number(input.value);
        if (v) {
          input.value = rec;
          upd();
        }
        return write(v ? null : wanted);
      });
      const marks = [1024, Math.round(max / 2 / 1024) * 1024, max].map((v) => h('span', { style: { left: `${((v - 1024) / (max - 1024)) * 100}%` } }, fmt.mb(v)));
      // How the launcher gets to its number: the computer's memory, then 1 GB more for every 40 mods.
      const mods = info.modCount;
      const how = i.loader === 'vanilla' ? 'Bez modów gra potrzebuje mało pamięci – reszta zostaje dla systemu.' : mods >= 40 ? `W tej instancji jest ${fmt.count(mods, 'mod', 'mody', 'modów')} – launcher dolicza 1 GB na każde 40 modów, najwyżej do połowy pamięci komputera.` : `W tej instancji jest ${fmt.count(mods, 'mod', 'mody', 'modów')}. Gdy przybędzie ich ponad 40, launcher sam doliczy pamięć – 1 GB na każde 40 modów.`;
      clear(
        ramCard,
        h('div.card-head', icon('memory'), h('h2.grow', 'Pamięć RAM'), h('span.dim', { style: { fontSize: '12px' } }, 'automatycznie'), autoToggle),
        h('div.ram', h('div.grow', input, h('div.ram-scale', marks)), value),
        warn,
        h('p.hint.opt-ram-how', icon('puzzle'), h('span', how)),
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
      // ZGC needs room to work in: under 4 GB of memory for the game the launcher starts the tuned G1 instead.
      const small = java.zgc && info.jvm.zgcRuns !== 'zgc';
      // ZGC without generational mode (before Java 21) would stutter – there the launcher starts the tuned G1 instead.
      const list = JVM.map((p) => {
        if (p.value === 'recommended') return { ...p, tag: 'Zalecane', text: info.jvm.runs === 'zgc' ? 'Tu launcher wybrał ZGC: sprząta pamięć w tle, a gra rysuje dalej – bez przycięć przy locie i wczytywaniu terenu.' : 'Tu launcher wybrał G1GC: sprząta pamięć w krótkich przerwach, lekko dla procesora.' };
        if (p.value === 'zgc' && !java.zgc) return { ...p, off: true, tag: `Wymaga Javy 21`, text: `Dostępne od Minecrafta 1.20.5. W tej instancji (Java ${java.major}) launcher użyje G1GC.` };
        if (p.value === 'zgc' && small) return { ...p, off: true, tag: `Od ${fmt.mb(info.jvm.zgcMinMb)} pamięci`, text: `ZGC potrzebuje zapasu pamięci. Ta instancja ma ${fmt.mb(info.jvm.memoryMb)}, więc launcher użyje G1GC – z nim gra będzie płynniejsza.` };
        return p;
      });
      const shown = current === 'custom' ? null : current;
      clear(
        jvmCard,
        h('div.card-head', icon('java'), h('h2.grow', 'Flagi Javy'), HS.chip(`Java ${java.major}`, 'accent'), shown ? h('button.btn.sm', { onclick: () => flagsDialog(info, shown === 'zgc' && (!java.zgc || small) ? 'g1' : shown) }, icon('list'), 'Pokaż flagi') : null),
        presetGrid(list, current, async (v) => {
          await attempt(() => api.instances.update(i.id, { jvmPreset: v }));
          await state.refreshInstances();
          drawJvm();
          drawState();
        }),
        h(
          'p.hint',
          { style: { marginTop: '10px' } },
          java.own
            ? `Ta instancja używa własnej Javy ${java.major} – flagi są dobrane właśnie do niej.`
            : `Ta instancja ${java.known ? 'działa' : 'będzie działać'} na Javie ${java.major} – launcher sam ją pobiera i dobiera do niej flagi${java.major >= 25 ? ' (w Javie 25 także mniejsze obiekty w pamięci)' : ''}.`,
        ),
        h('p.hint', 'Każdy zestaw flag jest sprawdzony na Javie 8, 17, 21 i 25 – gra zawsze z nim wystartuje.'),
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
        // the state and the checks follow the new settings (the view distance may have been a warning)
        api.optimizer.info(i.id).then((fresh) => {
          if (inst()?.id !== i.id) return;
          info = fresh;
          drawBoosts();
          drawState();
          drawNotes();
        }, () => {});
      }
      return Boolean(res);
    }

    function drawGfx() {
      const rec = info.recommendation.optionsPreset;
      const btn = h('button.btn', {}, icon('check'), 'Zastosuj');
      btn.onclick = () => HS.busy(btn, () => applyGfx(gfx));
      // „Silnik grafiki” (Minecraft 26.2 and newer): which of the two is faster depends on the card and its driver
      const engine = info.drawApi;
      const pickEngine = async (value) => {
        const i = inst();
        const res = await attempt(() => api.optimizer.apply(i.id, { engine: value }), 'Zapisano. Zobaczysz to przy następnym uruchomieniu gry.');
        if (res && inst()?.id === i.id) info.drawApi = res.drawApi;
        drawGfx();
      };
      const engineRow = engine
        ? h(
            'div.set-row.opt-engine',
            h('div.txt', h('b', 'Silnik grafiki'), h('small', engine.picked === 'opengl' ? 'Teraz OpenGL – launcher dobrał go do Twojej karty. Nie wiesz, który szybszy? Zrób Test FPS na jednym i na drugim.' : 'Czym gra rysuje obraz. Nie wiesz, który szybszy? Zrób Test FPS na jednym i na drugim.')),
            HS.select(
              [
                { value: 'auto', label: 'Automatycznie' },
                { value: 'vulkan', label: 'Vulkan (nowszy)' },
                { value: 'opengl', label: 'OpenGL (starszy)' },
              ],
              engine.value,
              pickEngine,
            ),
          )
        : null;
      clear(
        gfxCard,
        h('div.card-head', icon('palette'), h('h2.grow', 'Ustawienia grafiki'), btn),
        presetGrid(gfxList(info).map((p) => ({ ...p, tag: p.value === rec ? 'Zalecane' : null })), gfx, (v) => ((gfx = v), drawGfx())),
        info.boost?.weak.on && info.boost.weak.graphics === 'mode' ? h('p.hint.warn', { style: { marginTop: '10px' } }, 'Włączony jest tryb „Słaby komp / laptop”. Wybór zestawu zmieni samą grafikę – mody, pamięć i priorytet zostaną z trybu.') : null,
        h('p.hint', { style: { marginTop: '10px' } }, 'Zmienia ustawienia gry tej instancji (odległość renderowania, cienie, cząsteczki, limit FPS, VSync…). Limit FPS launcher dobiera do odświeżania monitora – klatek ponad nie i tak nie widać. Klawisze i reszta zostają.'),
        info.guard ? setRow('Strażnik FPS', 'Pilnuje, żeby gra nie spadała poniżej 60 FPS. Gdy robi się ciężko, na chwilę chowa dalekie drobiazgi i przybliża mgłę, a potem sam wszystko oddaje. Graczy nie ukrywa nigdy. Dokładniej ustawisz go w grze: Hammer Mody → Wydajność.', HS.saved(HS.toggle(state.settings.fpsGuard !== false), (v) => attempt(() => state.setSettings({ fpsGuard: v }))), 'guard') : null,
        engineRow,
      );
    }

    function drawSys() {
      const i = inst();
      const s = state.settings;
      const win = state.info?.platform === 'win32';
      const set = (patch) => attempt(() => state.setSettings(patch));
      clear(
        sysCard,
        h('div.card-head', icon('gauge'), h('h2', 'System')),
        h(
          'div.settings',
          setRow('Wysoki priorytet gry', 'System daje grze więcej czasu procesora niż programom w tle. Dla wszystkich instancji.', HS.saved(HS.select(PRIORITY, s.processPriority), (v) => set({ processPriority: v })), 'priority'),
          setRow(
            'Priorytet tej instancji',
            `Możesz ustawić inny tylko dla „${i.name}”.`,
            HS.saved(HS.select([{ value: '', label: 'Jak wyżej' }, ...PRIORITY.map((p) => ({ value: p.value, label: p.label.replace(' (zalecany)', '') }))], i.processPriority ?? ''), async (v) => {
              const ok = await attempt(() => api.instances.update(i.id, { processPriority: v || null }));
              if (ok) await state.refreshInstances();
              return ok;
            }),
          ),
          win ? setRow('Wydajna karta graficzna', 'Na laptopach wymusza kartę dedykowaną (NVIDIA/AMD) zamiast zintegrowanej.', HS.saved(HS.toggle(s.gpuPreference), (v) => set({ gpuPreference: v })), 'gpu') : null,
          gpuHelp(),
          win
            ? setRow(
                'Plan zasilania na czas gry',
                'Gdy grasz na zasilaczu, Windows przechodzi na plan „Wysoka wydajność” – procesor nie zwalnia między klatkami. Po wyjściu z gry wraca Twój plan. Najwięcej daje na komputerach stacjonarnych.',
                HS.saved(HS.toggle(Boolean(s.powerPlan)), (v) => set({ powerPlan: v })),
                'power',
              )
            : null,
          setRow('Tryb laptopa', 'Na baterii gra dostaje lżejszą grafikę, na zasilaczu wracają Twoje ustawienia – także w otwartej grze. Wyłączony: launcher niczego nie zmienia.', HS.saved(HS.toggle(s.laptopMode !== false), (v) => set({ laptopMode: v })), 'laptop'),
          s.laptopMode !== false ? h('div.set-row.laptop-level', { 'data-tour': 'laptop-level' }, h('div.txt', h('b', 'Moc trybu laptopa'), h('small', (LAPTOP.find((l) => l.value === s.laptopLevel) ?? LAPTOP[0]).text)), h('div.ctl', HS.seg(LAPTOP, s.laptopLevel ?? 'light', (v) => set({ laptopLevel: v }).then((ok) => ok || drawSys())))) : null,
          setRow('Po uruchomieniu gry', 'Ukryty launcher nie zabiera pamięci ani procesora.', HS.saved(HS.select([{ value: 'hide', label: 'Ukryj do zasobnika' }, { value: 'minimize', label: 'Zminimalizuj' }, { value: 'keep', label: 'Zostaw otwarty' }], s.afterLaunch), (v) => set({ afterLaunch: v })), 'after'),
        ),
      );
    }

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
        modPlan = null;
        drawState();
        drawTabs();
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
        plan = await api.optimizer.plan(i.id, { turbo: turbo || Boolean(info.boost?.weak.on), weak: Boolean(info.boost?.weak.on), shaders });
      } catch (err) {
        if (mine !== planRun) return undefined;
        return clear(list, HS.empty('warning', 'Brak połączenia z Modrinth', err.message, h('button.btn', { onclick: drawMods }, icon('refresh'), 'Spróbuj ponownie')));
      }
      if (mine !== planRun) return undefined;
      modPlan = plan;
      drawState();
      drawTabs();
      const missing = plan.mods.filter((m) => m.available && !m.installed);
      btn.dataset.install = missing.length ? 'mods' : 'none';
      btn.disabled = working || !missing.length;
      btn.lastChild.textContent = missing.length ? `Zainstaluj (${missing.length})` : 'Komplet';
      btn.onclick = () =>
        install(btn, async () => {
          // with „Słaby komp / laptop” on, new mods are that mode's (it switches them off again when it goes)
          const res = info.boost?.weak.on ? await attempt(() => api.optimizer.boost(i.id, { weak: true })) : await attempt(() => api.optimizer.apply(i.id, { mods: true, turbo, shaders }));
          if (!res) return;
          const added = (res.installed ?? res.summary?.mods?.installed ?? []).join(', ');
          HS.toast('ok', added ? `Zainstalowano: ${added}.` : 'Nie było nic nowego do zainstalowania.');
          for (const w of res.warnings ?? []) HS.toast('warning', w, 8000);
          await state.refreshInstances();
          drawMods();
          refreshInfo();
        });
      const row = (m) =>
        h(
          `div.mod-check${m.available ? '' : '.na'}`,
          h('span', { style: { color: m.installed ? 'var(--ok)' : 'var(--accent)', display: 'grid', fontSize: '18px' } }, icon(m.installed ? 'check-circle' : m.available ? 'download' : 'x-circle')),
          h('div.grow', h('b', m.name), h('small', m.why)),
          h('span.state', m.installed ? HS.chip(m.off ? 'Wyłączony' : 'Zainstalowany', m.off ? 'warn' : 'ok') : m.available ? HS.chip(m.version?.number ? `Dostępny · ${m.version.number}`.slice(0, 26) : 'Dostępny', 'accent') : HS.chip(`Brak dla ${i.mcVersion}`)),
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

    /* ── „Ulepszenia gry”: optional switches – a nicer, more comfortable game; never part of „Zoptymalizuj wszystko” ── */
    let extrasPlan = null; // { supported, groups } of the instance below
    let extrasFor = '';
    let extrasRun = 0;
    const extrasKey = () => {
      const i = inst();
      return i ? `${i.id}|${i.mcVersion}|${i.loader}` : '';
    };
    async function drawExtras({ fresh = false } = {}) {
      const i = inst();
      const mine = ++extrasRun;
      const head = h('div.card-head', icon('sparkles'), h('h2.grow', 'Ulepszenia gry'));
      const intro = h('p.opt-extras-intro', 'Ładniejsza i wygodniejsza gra – bez cheatów i bez przewagi nad innymi. Te dodatki nie dają FPS, więc „Zoptymalizuj wszystko” ich nie rusza. Włącz tylko to, co chcesz.');
      if (i.loader === 'vanilla') {
        extrasPlan = null;
        return clear(extrasCard, head, HS.empty('puzzle', 'Instancja bez loadera', 'Ulepszenia gry to mody – działają z Fabric, Quilt, Forge i NeoForge. Zmień loader, aby je włączyć.', h('button.btn.primary', { onclick: () => HS.editInstance(i) }, icon('pen'), 'Zmień loader')));
      }
      if (fresh || extrasFor !== extrasKey()) extrasPlan = null;
      if (!extrasPlan) {
        clear(extrasCard, head, intro, h('div.rows', [1, 2, 3, 4, 5].map(() => h('div.skeleton', { style: { height: '50px' } }))));
        try {
          const plan = await api.optimizer.plan(i.id, { extras: true });
          if (mine !== extrasRun) return undefined;
          extrasPlan = plan;
          extrasFor = extrasKey();
        } catch (err) {
          if (mine !== extrasRun) return undefined;
          return clear(extrasCard, head, intro, HS.empty('warning', 'Brak połączenia z Modrinth', err.message, h('button.btn', { onclick: () => drawExtras({ fresh: true }) }, icon('refresh'), 'Spróbuj ponownie')));
        }
      }
      if (extrasPlan.untested) {
        // Offered only where the whole set was really started in a game – the page says where that is.
        const names = (extrasPlan.started?.loaders ?? []).map((l) => HS.LOADERS?.[l]?.name ?? l).join(', ');
        const versions = (extrasPlan.started?.versions ?? []).join(', ');
        drawTabs();
        return clear(
          extrasCard,
          head,
          intro,
          HS.empty('shield', 'Jeszcze nie dla tej instancji', `Każdy z tych dodatków najpierw uruchamiamy sami w prawdziwej grze, razem z całym zestawem. Na razie sprawdziliśmy ${names} na Minecrafcie ${versions}. Ta instancja ma ${HS.LOADERS?.[i.loader]?.name ?? i.loader} ${i.mcVersion}.`, h('button.btn', { onclick: () => HS.editInstance() }, icon('plus'), 'Nowa instancja')),
        );
      }
      const groups = extrasPlan.groups ?? [];
      const on = groups.reduce((n, g) => n + g.mods.filter((m) => m.on).length, 0);
      head.append(HS.chip(on ? `Włączone: ${on}` : 'Nic nie włączono', on ? 'ok' : null));
      drawTabs();
      const row = (m) => {
        const sw = m.available || m.installed ? HS.toggle(m.on, (v) => flip(m, v, sw, el)) : null;
        if (sw) {
          const input = sw.querySelector('input');
          input.dataset.install = 'extra';
          input.disabled = working;
          input.setAttribute('aria-label', m.name);
        }
        const el = h(
          `div.mod-check.opt-extra${m.available || m.installed ? '' : '.na'}${m.on ? '.on' : ''}`,
          { 'data-extra': m.slug },
          h('span.opt-extra-icon', icon(m.on ? 'check-circle' : m.available || m.installed ? 'plus' : 'x-circle')),
          h('div.grow', h('b', { 'data-no-i18n': '' }, m.name), h('small', m.why), m.note ? h('small.opt-extra-note', icon('warning'), h('span', m.note)) : null),
          sw ? h('span.state', sw) : h('span.state', HS.chip(`Brak dla ${i.mcVersion}`)),
        );
        return el;
      };
      return clear(
        extrasCard,
        head,
        intro,
        h(
          'div.rows',
          groups.map((g) => [h('div.tier-head', h('b', icon(g.icon), g.title), h('span', g.text), h('span.count', `${g.mods.filter((m) => m.on).length}/${g.mods.filter((m) => m.available || m.installed).length}`)), g.mods.map(row)]),
        ),
        h('p.hint.opt-extras-foot', icon('info'), h('span', 'Wyłączony dodatek zostaje w Mody → Zainstalowane (jako wyłączony plik) – jego ustawienia nie znikają. Minimapę, zoom, podgląd shulkera, nieba i HUD-y masz już w Hammer Client.')),
      );
    }
    /** A switch of „Ulepszenia gry”: installs (with what the mod needs) or switches the file off / on again. */
    function flip(m, on, sw, row) {
      const i = inst();
      const input = sw.querySelector('input');
      const run = install(null, async () => {
        row.classList.add('busy');
        const res = await attempt(() => api.optimizer.apply(i.id, { extras: on ? { on: [m.slug] } : { off: [m.slug] } }));
        row.classList.remove('busy');
        if (!res || inst()?.id !== i.id) return void (input.checked = !on);
        const later = res.later ? ' Zadziała po ponownym uruchomieniu gry.' : '';
        if (on) {
          const failed = (res.failed ?? []).length || (res.missing ?? []).length;
          const libs = (res.installed ?? []).filter((name) => name !== m.name);
          if (failed) HS.toast('err', `Nie udało się włączyć: ${m.name}. Spróbuj jeszcze raz za chwilę.`, 6500);
          else HS.toast('ok', libs.length ? `Włączono: ${m.name}. Doszły też biblioteki: ${libs.join(', ')}.${later}` : `Włączono: ${m.name}.${later}`);
        } else HS.toast('ok', `Wyłączono: ${m.name}.${later}`);
        for (const w of res.warnings ?? []) HS.toast('warning', w, 8000);
        await state.refreshInstances();
        await drawExtras({ fresh: true });
        refreshInfo();
      });
      if (!run) input.checked = !on; // (another install is running – the switch stays where it was)
    }

    /** After a change of the mods: the state, the checks and the memory advice follow (the page is not drawn anew). */
    async function refreshInfo() {
      const i = inst();
      try {
        const fresh = await api.optimizer.info(i.id);
        if (inst()?.id !== i.id || !info) return;
        info = fresh;
        drawTiles();
        drawBoosts();
        drawState();
        drawNotes();
        drawRam();
        drawJvm();
      } catch {
        // (the page keeps what it had – the next open asks again)
      }
    }

    const picker = HS.instancePicker();
    const instBtn = picker.el;
    const drawInstBtn = picker.draw;

    clear(
      root,
      (page = h(
        'div.page.opt-page',
        h('div.page-head', h('div', h('h1', HS.pageMark('gauge'), 'Optymalizacja'), h('p', 'Więcej FPS i mniej lagów – dobrane pod Twój komputer i tę instancję.')), h('div.actions.pick-for', h('button.pick-hint', { type: 'button', tabIndex: -1, onclick: (e) => (e.stopPropagation(), instBtn.click()) }, h('span', 'Wybierz instancję do optymalizacji'), icon('arrow-right')), instBtn)),
        failBox,
        h('section.opt-quick', { 'aria-label': 'Szybko' }, h('div.opt-top', h('div.glass.opt-main', autoBox), boostBox), more),
        notesBox,
        tabsBox,
        host,
      )),
    );
    drawSection();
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
        modPlan = null;
        extrasPlan = null;
        load();
      } else if (info) {
        drawSys();
        drawBoosts();
        drawState();
      }
    };
    // A test of this instance ended while the page is open: its result is the news – „Test FPS” opens by itself
    // (the toast has no „Zobacz wynik” link on this page, the card used to be in view).
    const benchDone = (res) => res?.instanceId === inst()?.id && HS.optimizeUi.open('fps');
    const offs = [bus.on('settings', refresh), bus.calm('instances', refresh), bus.calm('benchmark', benchDone), bus.calm('tuned', (res) => res?.instanceId === inst()?.id && load())];
    return () => {
      planRun += 1;
      extrasRun += 1;
      showSection = null;
      showState = null;
      bench.stop();
      shaderCard.stop();
      offs.forEach((f) => f());
    };
  }

  HS.views.optimize = { title: 'Optymalizacja', icon: 'gauge', render };
})();
