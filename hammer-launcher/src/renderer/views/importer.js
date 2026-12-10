'use strict';
/* Import z innych launcherów – instances of the CurseForge App, Prism Launcher and MultiMC become Hammer instances
   (src/main/importer.js): the same Minecraft and loader, and a copy of their mods, settings, worlds, packs and server
   list. The launcher looks in the usual folders by itself; any other folder (MultiMC is portable) is picked by hand.
   The copy runs in the background like „Duplikuj” – the instance is on the list at once, with its bar. */

(() => {
  const { api, h, clear, icon, fmt, state, attempt, LOADERS } = HS;

  // Each launcher with its colour and mark (the tiles keep the launcher's warm look; the colour only tells them apart).
  const SOURCES = {
    curseforge: { name: 'CurseForge', icon: 'fire', cls: 'cf' },
    prism: { name: 'Prism Launcher', icon: 'gem', cls: 'prism' },
    multimc: { name: 'MultiMC', icon: 'cube', cls: 'mmc' },
  };
  const COPIED = [
    ['puzzle', 'Mody'],
    ['sliders', 'Konfiguracja modów'],
    ['map', 'Światy'],
    ['image', 'Paczki zasobów'],
    ['sun', 'Shadery'],
    ['gear', 'Ustawienia gry'],
    ['server', 'Lista serwerów'],
  ];

  /** One line under the name: „Minecraft 1.20.1 · Forge 47.2.0 · 124 mody · 3 światy”. */
  function meta(it) {
    const loader = it.loader && it.loader !== 'vanilla' ? `${it.loaderName ?? LOADERS[it.loader]?.name ?? it.loader}${it.loaderVersion ? ` ${it.loaderVersion}` : ''}` : it.loader === 'vanilla' ? 'Vanilla' : null;
    return [it.mc ? `Minecraft ${it.mc}` : null, loader, fmt.count(it.mods, 'mod', 'mody', 'modów'), it.worlds ? fmt.count(it.worlds, 'świat', 'światy', 'światów') : null].filter(Boolean).join(' · ');
  }

  function open() {
    let found = null; // [{ token, kind, source, name, mc, loader, … }] – null while the launcher looks
    let picked = null; // the token chosen
    let hammerClient = true;
    let failed = null;
    const list = h('div.import-list');
    const extra = h('div.import-extra');
    const go = h('button.btn.primary', { type: 'button', disabled: true }, icon('import'), 'Importuj');
    const pick = h('button.btn', { type: 'button', title: 'Instancja z MultiMC albo z innego folderu' }, icon('folder'), 'Wybierz folder…');

    const chosen = () => found?.find((it) => it.token === picked) ?? null;

    function item(it) {
      const src = SOURCES[it.kind] ?? SOURCES.prism;
      const off = Boolean(it.problem);
      return h(
        `button.import-item.${src.cls}${it.token === picked ? '.on' : ''}${off ? '.off' : ''}`,
        {
          type: 'button',
          disabled: off,
          'aria-pressed': String(it.token === picked),
          onclick: () => {
            picked = it.token;
            draw();
          },
        },
        h('span.import-badge', icon(src.icon)),
        h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', { title: it.name }, it.name)), h('small.ellipsis', off ? it.problem : meta(it))),
        h('span.import-source', src.name),
        it.token === picked ? h('span.import-check', icon('check')) : null,
      );
    }

    function draw() {
      if (failed) clear(list, HS.empty('warning', 'Nie udało się przeszukać folderów', failed));
      else if (!found) clear(list, [1, 2, 3].map(() => h('div.skeleton.import-skel')));
      else if (!found.length) clear(list, h('div.import-empty', HS.empty('search', 'Nie znaleziono instancji', 'CurseForge i Prism Launcher nie mają instancji w swoich zwykłych folderach. Instancję z MultiMC albo z innego miejsca wskaż przyciskiem „Wybierz folder…”.')));
      else clear(list, found.map(item));
      const it = chosen();
      const fits = it && ['fabric', 'quilt'].includes(it.loader) && HS.hammerClientFits(it.mc, it.loader);
      clear(
        extra,
        it
          ? h(
              'div.import-what',
              h('div.import-what-head', icon('copy'), h('b', 'Launcher skopiuje'), h('span.dim', '– oryginał zostaje bez zmian')),
              h('div.import-chips', COPIED.map(([ic, text]) => HS.chip(text, null, ic))),
              fits ? h('div.set-row.import-hc', h('div.txt', h('b', 'Dodaj Hammer Client'), h('small', 'Własne menu, panel modułów i HUD – razem z modami tej instancji.')), h('div.ctl', HS.toggle(hammerClient, (v) => (hammerClient = v)))) : null,
            )
          : found?.length
            ? h('p.hint', 'Wybierz instancję z listy.')
            : null,
      );
      go.disabled = !it;
    }

    async function load(read) {
      failed = null;
      try {
        const res = await read();
        if (res === null) return; // the folder dialog was closed
        // A picked folder: its instances come first, the ones found before stay below.
        found = read === api.importer.scan ? res : [...res, ...(found ?? []).filter((x) => !res.some((y) => y.name === x.name && y.kind === x.kind && y.folder === x.folder))];
        if (read !== api.importer.scan && !res.length) HS.toast('warning', 'W tym folderze nie ma instancji CurseForge, Prism Launchera ani MultiMC.', 7000);
        if (read !== api.importer.scan && res.length) picked = res.find((x) => !x.problem)?.token ?? picked;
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
          h('div.import-marks', Object.values(SOURCES).map((s) => h(`span.import-mark.${s.cls}`, { title: s.name }, icon(s.icon)))),
          h('p.muted', 'Przenieś instancję z CurseForge, Prism Launchera albo MultiMC – z tą samą wersją Minecrafta, loaderem, modami, światami i ustawieniami. Launcher robi kopię w tle, oryginał zostaje nietknięty.'),
        ),
        list,
        extra,
      ),
      foot: [pick, h('span.grow'), h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go],
    });
    pick.onclick = () => HS.busy(pick, () => load(api.importer.pick));
    go.onclick = async () => {
      const it = chosen();
      if (!it) return;
      m.close();
      HS.toast('info', 'Importuję instancję – jest już na liście, pasek pokazuje postęp kopiowania.', 6000);
      HS.go('instances');
      const res = await attempt(() => api.importer.install(it.token, { hammerClient }));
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
