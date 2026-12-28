'use strict';
/* Import z innych launcherów i klientów (src/main/importer.js, otherclients.js): what one plays in Lunar Client, Dawn, Badlion,
   the Modrinth App, CurseForge, Prism … becomes a Hammer instance – the same Minecraft and loader, and a copy of its mods,
   settings, worlds, packs and server list (every one a switch). The launcher looks in the usual folders by itself; any other
   folder is picked by hand. The copy runs in the background like „Duplikuj” – the instance is on the list at once, with its bar.

   Also here: HS.sources – the name, mark and colours of every launcher and client, for this window and for „Z innego klienta”
   (views/bring.js). The marks are the launcher's own signs, never the clients' logos. */

(() => {
  const { api, h, clear, icon, fmt, state, attempt, LOADERS } = HS;

  /** kind → [name, icon, light colour, dark colour] */
  const LIST = {
    lunar: ['Lunar Client', 'moon', '#cfd8ff', '#4350b8'],
    dawn: ['Dawn', 'sun', '#ffdca6', '#cf5f22'],
    feather: ['Feather Client', 'feather', '#bfeeff', '#2378a8'],
    badlion: ['Badlion Client', 'shield', '#ffb7a6', '#a02c22'],
    labymod: ['LabyMod', 'bolt', '#a6d4ff', '#1f5cb2'],
    norisk: ['NoRisk Client', 'heart', '#ffa8c0', '#a3224c'],
    oneclient: ['OneClient', 'gamepad', '#b1c1ff', '#2c3ea0'],
    official: ['Minecraft Launcher', 'cube', '#b9efa0', '#2f7d3a'],
    curseforge: ['CurseForge', 'fire', '#ffc09b', '#b3481b'],
    modrinth: ['Modrinth App', 'seedling', '#9df3bd', '#15803d'],
    prism: ['Prism Launcher', 'gem', '#a8f3d6', '#1f7a62'],
    multimc: ['MultiMC', 'cubes', '#c4d8ff', '#2f4c97'],
    polymc: ['PolyMC', 'layers', '#d3c7ff', '#4f3f9c'],
    atlauncher: ['ATLauncher', 'rocket', '#ffe1a0', '#9a6a12'],
    gdlauncher: ['GDLauncher', 'dragon', '#a5e8ff', '#1f6d94'],
    ftb: ['FTB App', 'box', '#ffcf9a', '#8f4a1c'],
    technic: ['Technic', 'wrench', '#e2e6ee', '#59657a'],
    tlauncher: ['TLauncher', 'play', '#a8e4ff', '#28709c'],
    sklauncher: ['SKlauncher', 'star', '#ffe59a', '#9b7a16'],
    folder: ['Inny folder', 'folder', '#ffd0a0', '#7d4a22'],
  };
  const source = (kind) => {
    const [name, ic, a, b] = LIST[kind] ?? LIST.folder;
    return { name, icon: ic, style: { '--a': a, '--b': b } };
  };
  /** The round mark of a launcher or a client. */
  const mark = (kind, cls = 'import-badge') => {
    const s = source(kind);
    return h(`span.${cls}`, { title: s.name, style: s.style }, icon(s.icon));
  };
  HS.sources = { LIST, source, mark };

  /** What comes along: [the part, icon, name]. */
  const PARTS = [
    ['mods', 'puzzle', 'Mody'],
    ['config', 'sliders', 'Konfiguracja modów'],
    ['saves', 'map', 'Światy'],
    ['resourcepacks', 'image', 'Paczki zasobów'],
    ['shaderpacks', 'sun', 'Shadery'],
    ['options.txt', 'gear', 'Ustawienia gry'],
    ['servers.dat', 'server', 'Lista serwerów'],
  ];

  /** One line under the name: „Minecraft 1.20.1 · Forge 47.2.0 · 124 mody · 3 światy”. */
  function meta(it) {
    const loader = it.loader && it.loader !== 'vanilla' ? `${it.loaderName ?? LOADERS[it.loader]?.name ?? it.loader}${it.loaderVersion ? ` ${it.loaderVersion}` : ''}` : it.loader === 'vanilla' && !it.ask ? 'Vanilla' : null;
    return [it.mc ? `Minecraft ${it.mc}` : 'wybierzesz wersję', loader, it.mods ? fmt.count(it.mods, 'mod', 'mody', 'modów') : null, it.worlds ? fmt.count(it.worlds, 'świat', 'światy', 'światów') : null].filter(Boolean).join(' · ');
  }

  function open() {
    let found = null; // [{ token, kind, source, name, mc, loader, … }] – null while the launcher looks
    let picked = null; // the token chosen
    let only = null; // the one launcher the list shows (null = all)
    let hammerClient = true;
    let failed = null;
    let versions = null; // Minecraft's versions, for what does not say its own
    let mc = null; // the version picked for such a one
    const sizes = new Map(); // token → { mods: { size } | null, … }
    const left = new Set(); // the parts switched off
    const filter = h('div.import-filter');
    const list = h('div.import-list');
    const extra = h('div.import-extra');
    const go = h('button.btn.primary', { type: 'button', disabled: true }, icon('import'), 'Importuj');
    const pick = h('button.btn', { type: 'button', title: 'Wskaż folder instancji, całego launchera albo klienta, .minecraft lub folder ze światami' }, icon('folder'), 'Wybierz folder…');

    const chosen = () => found?.find((it) => it.token === picked) ?? null;

    function choose(it) {
      if (picked !== it.token) left.clear();
      picked = it.token;
      mc = it.mc;
      draw();
      extra.scrollIntoView({ block: 'nearest' }); // (what will be copied stands under the list)
      if (!sizes.has(it.token)) {
        api.importer.parts(it.token).then(
          (res) => {
            sizes.set(it.token, res);
            if (!list.isConnected || picked !== it.token) return;
            draw();
            extra.scrollIntoView({ block: 'nearest' });
          },
          () => null,
        );
      }
      if (it.ask && !versions) {
        api.versions.minecraft({ snapshots: false }).then(
          (all) => {
            versions = all.map((v) => v.id);
            if (list.isConnected) draw();
          },
          () => null,
        );
      }
    }

    function item(it) {
      const off = Boolean(it.problem);
      return h(
        `button.import-item${it.token === picked ? '.on' : ''}${off ? '.off' : ''}`,
        { type: 'button', disabled: off, 'data-kind': it.kind, 'aria-pressed': String(it.token === picked), onclick: () => choose(it) },
        mark(it.kind),
        h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', { title: it.name }, it.name)), h('small.ellipsis', off ? it.problem : meta(it))),
        h('span.import-source', source(it.kind).name),
        it.token === picked ? h('span.import-check', icon('check')) : null,
      );
    }

    /** One button per launcher found – only when there is more than one. */
    function drawFilter() {
      const kinds = [...new Set((found ?? []).map((it) => it.kind))];
      if (only && !kinds.includes(only)) only = null;
      const button = (kind, text, n) => h(`button.import-kind${only === kind ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(only === kind), onclick: () => ((only = kind), draw()) }, kind ? mark(kind, 'import-dot') : null, h('span', text), h('small', String(n)));
      clear(filter, kinds.length > 1 ? [button(null, 'Wszystko', found.length), kinds.map((k) => button(k, source(k).name, found.filter((it) => it.kind === k).length))] : null);
    }

    /** The parts as switches, with how much each takes. */
    function parts(it) {
      const there = sizes.get(it.token);
      return PARTS.filter(([id]) => !there || there[id]).map(([id, ic, text]) => {
        const on = !left.has(id);
        const size = there?.[id];
        return h(
          `button.import-part${on ? '.on' : ''}`,
          { type: 'button', 'aria-pressed': String(on), 'data-part': id, title: on ? 'Kliknij, żeby tego nie kopiować' : 'Kliknij, żeby to też skopiować', onclick: () => (on ? left.add(id) : left.delete(id), draw()) },
          icon(on ? 'check' : ic),
          h('span', text),
          size && size.size > 1024 * 1024 ? h('small', `${size.partial ? 'ponad ' : ''}${fmt.size(size.size)}`) : null,
        );
      });
    }

    function draw() {
      drawFilter();
      const shown = (found ?? []).filter((it) => !only || it.kind === only);
      if (failed) clear(list, HS.empty('warning', 'Nie udało się przeszukać folderów', failed));
      else if (!found) clear(list, [1, 2, 3].map(() => h('div.skeleton.import-skel')));
      else if (!found.length) clear(list, h('div.import-empty', HS.empty('search', 'Nie znaleziono innego Minecrafta', 'Żaden znany launcher ani klient nie ma nic w swoich zwykłych folderach. Jeśli Twój jest gdzie indziej, wskaż jego folder przyciskiem „Wybierz folder…”.')));
      else clear(list, shown.map(item));
      const it = chosen();
      if (it?.ask && !mc && versions) mc = versions.find((v) => HS.hammerClientFits(v, 'fabric')) ?? versions[0] ?? null;
      const version = it?.ask ? mc : it?.mc;
      const plain = it?.loader === 'vanilla';
      const fits = it && (plain || ['fabric', 'quilt'].includes(it.loader)) && HS.hammerClientFits(version, plain ? 'fabric' : it.loader);
      const options = versions && (mc && !versions.includes(mc) ? [mc, ...versions] : versions);
      clear(
        extra,
        it
          ? h(
              'div.import-what',
              h('div.import-what-head', icon('copy'), h('b', 'Launcher skopiuje'), h('span.dim', '– oryginał zostaje bez zmian')),
              h('div.import-parts', parts(it)),
              it.shared ? h('p.hint', 'Z tego folderu gra kilka programów, więc skopiują się wszystkie jego światy. Chcesz tylko wybrane? Światy → „Z innego klienta”.') : null,
              it.ask ? h('div.set-row.import-ask', h('div.txt', h('b', 'Wersja Minecrafta'), h('small', 'Ten klient gra w wielu wersjach z jednego folderu – wybierz, na której chcesz grać.')), h('div.ctl', options ? HS.select(options.map((v) => ({ value: v, label: v })), mc, (v) => ((mc = v), draw())) : h('span.dim', 'wczytuję…'))) : null,
              fits
                ? h('div.set-row.import-hc', h('div.txt', h('b', 'Dodaj Hammer Client'), h('small', plain ? 'Własne menu, panel modułów i HUD. Instancja dostanie do tego loader Fabric.' : 'Własne menu, panel modułów i HUD – razem z modami tej instancji.')), h('div.ctl', HS.toggle(hammerClient, (v) => (hammerClient = v))))
                : null,
            )
          : found?.length
            ? h('p.hint', 'Wybierz z listy, co chcesz przenieść.')
            : null,
      );
      go.disabled = !it || (it.ask && !mc);
    }

    async function load(read) {
      failed = null;
      try {
        const res = await read();
        if (res === null) return; // the folder dialog was closed
        // A picked folder: its instances come first, the ones found before stay below.
        found = read === api.importer.scan ? res : [...res, ...(found ?? []).filter((x) => !res.some((y) => y.name === x.name && y.kind === x.kind && y.folder === x.folder))];
        if (read !== api.importer.scan && !res.length) HS.toast('warning', 'W tym folderze nie ma Minecrafta – ani instancji, ani światów.', 7000);
        const first = read !== api.importer.scan ? res.find((x) => !x.problem) : null;
        if (first) {
          only = null;
          choose(first);
        }
      } catch (err) {
        if (!found) failed = err?.message ?? String(err);
        else HS.toast('err', err?.message ?? String(err), 6500);
      }
      if (list.isConnected) draw();
    }

    const m = HS.modal({
      title: 'Import z innego launchera',
      icon: 'arrow-right-in',
      wide: true,
      body: h(
        'div.form.import-form',
        h(
          'div.import-hero',
          h('div.import-marks', ['lunar', 'dawn', 'modrinth', 'curseforge', 'prism'].map((k) => mark(k, 'import-mark'))),
          h('p.muted', 'Przenieś to, w co grasz gdzie indziej: Lunar Client, Dawn (dawny Feather), Badlion, LabyMod, Modrinth App, CurseForge, Prism Launcher i inne – z tą samą wersją Minecrafta, modami, światami i ustawieniami. Launcher robi kopię w tle, oryginał zostaje nietknięty.'),
        ),
        filter,
        list,
        extra,
      ),
      foot: [pick, h('span.grow'), h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go],
    });
    pick.onclick = () => HS.busy(pick, () => load(api.importer.pick));
    go.onclick = async () => {
      const it = chosen();
      if (!it) return;
      const there = sizes.get(it.token);
      const take = PARTS.map(([id]) => id).filter((id) => !left.has(id));
      if (!take.some((id) => !there || there[id])) return void HS.toast('warning', 'Zaznacz przynajmniej jedną rzecz do skopiowania.', 5000);
      m.close();
      HS.toast('info', 'Importuję instancję – jest już na liście, pasek pokazuje postęp kopiowania.', 6000);
      HS.go('instances');
      const res = await attempt(() => api.importer.install(it.token, { hammerClient, take, ...(it.ask && mc && { mc }) }));
      await state.refreshInstances().catch(() => {});
      if (!res) return;
      state.settings = await api.settings.get().catch(() => state.settings);
      await state.selectInstance(res.instance.id).catch(() => {});
      for (const note of res.notes ?? []) HS.toast('info', note, 9000);
      HS.toast('ok', 'Gotowe – zaimportowana instancja jest na liście. Kliknij GRAJ.', 7000);
    };
    draw();
    load(api.importer.scan);
  }

  HS.importerUi = { open };
})();
