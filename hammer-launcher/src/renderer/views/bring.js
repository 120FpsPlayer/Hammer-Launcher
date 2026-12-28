'use strict';
/* „Z innego klienta” (src/main/bring.js): worlds, the game's settings, servers and packs of any other Minecraft on this computer –
   Lunar Client, Dawn, Badlion, the official launcher, an instance of CurseForge or Modrinth …, or a folder picked by hand – copied
   into one instance. On the left the places (a folder several clients play in is one place), on the right what is there with
   checkboxes. The originals are only read. Opened from Światy, Serwery and the instance's menu; a whole instance: views/importer.js. */

(() => {
  const { api, h, clear, icon, fmt, state, attempt } = HS;
  const NEWER = 'Ten świat był otwierany w nowszej wersji gry – może się nie wczytać';

  const nameOf = (p) => (p.main ? 'Zwykły Minecraft' : (p.name ?? 'Wspólny folder'));
  /** „Minecraft Launcher, Lunar Client, Badlion Client” */
  const whoOf = (p) => p.kinds.map((k) => HS.sources.source(k).name).join(', ');
  const countOf = (p) => [p.worlds ? fmt.count(p.worlds, 'świat', 'światy', 'światów') : null, !p.worlds && p.options ? 'ustawienia' : null, !p.worlds && p.servers ? fmt.count(p.servers, 'serwer', 'serwery', 'serwerów') : null].filter(Boolean).join(' · ') || 'paczki';

  /**
   * instance: where to; focus: 'worlds' | 'servers' | 'options' – what the player came for (the place that has it opens first, and
   * servers / settings are ticked already); onDone(result) after something was copied.
   */
  function open(instance, { focus = 'worlds', onDone } = {}) {
    let places = null; // null = looking
    let error = null;
    let at = null; // the place shown
    let working = false;
    const worlds = new Map(); // token → [world] | Error
    const picked = new Set(); // folders of the worlds ticked
    const extras = { options: false, servers: false, resourcepacks: false, shaderpacks: false };

    const side = h('div.bring-side');
    const main = h('div.bring-main');
    const bar = HS.taskBar('bring');
    const copy = h('button.btn.primary', { type: 'button', disabled: true }, icon('download'), h('span', 'Skopiuj zaznaczone'));
    const cancel = h('button.btn.ghost', { type: 'button' }, 'Anuluj');
    const pick = h('button.btn', { type: 'button', title: 'Wskaż folder innego klienta, .minecraft, folder ze światami albo jeden świat' }, icon('folder'), 'Wybierz folder…');

    const list = () => worlds.get(at?.token);
    const usable = () => (Array.isArray(list()) ? list().filter((w) => !w.broken) : []);
    const anything = () => picked.size > 0 || Object.values(extras).some(Boolean);

    function drawFoot() {
      const running = state.running.has(instance.id);
      copy.disabled = working || running || !anything();
      copy.title = running ? 'Najpierw zamknij grę tej instancji' : '';
      cancel.disabled = working;
      pick.disabled = working;
    }

    function choose(place) {
      at = place;
      picked.clear();
      for (const k of Object.keys(extras)) extras[k] = k === focus && Boolean(place?.[k]);
      draw();
      if (!place || worlds.has(place.token)) return;
      if (!place.worlds) return void worlds.set(place.token, []);
      api.bring.worlds(instance.id, place.token).then(
        (res) => worlds.set(place.token, res),
        (err) => worlds.set(place.token, err),
      ).then(() => main.isConnected && at === place && draw());
    }

    function drawSide() {
      clear(
        side,
        places.map((p) =>
          h(
            `button.bring-place${p === at ? '.on' : ''}`,
            { type: 'button', disabled: working, 'aria-pressed': String(p === at), title: whoOf(p), onclick: () => p !== at && choose(p) },
            HS.sources.mark(p.main ? 'official' : p.kinds[0]),
            h('div.grow', p.main || !p.name ? h('b.ellipsis', nameOf(p)) : HS.raw(h('b.ellipsis', p.name)), h('small.ellipsis', p.main ? countOf(p) : `${HS.sources.source(p.kinds[0]).name} · ${countOf(p)}`)),
          ),
        ),
      );
    }

    function worldRow(w) {
      return h(
        `label.clean-row.pick-row${w.broken ? '.off' : ''}`,
        h('input', {
          type: 'checkbox', checked: picked.has(w.folder), disabled: w.broken || working,
          onchange: (e) => {
            if (e.target.checked) picked.add(w.folder);
            else picked.delete(w.folder);
            drawCount();
            drawFoot();
          },
        }),
        h('div.pic', w.iconUrl ? h('img', { src: w.iconUrl, alt: '' }) : icon('globe')),
        h(
          'div.grow',
          h('div.row.title', HS.raw(h('b.ellipsis', { title: w.name }, w.name)), w.broken ? HS.chip('Uszkodzony', 'warn', 'warning') : null, w.newer ? HS.chip('Nowsza wersja gry', 'warn', 'warning') : null, w.hardcore ? HS.chip('Hardcore', 'err', 'skull') : null),
          h('small.ellipsis', [w.version ? `Minecraft ${w.version}` : null, w.broken ? 'nie udało się odczytać level.dat' : `ostatnia gra: ${fmt.ago(w.lastPlayed)}`, w.folder !== w.name ? `folder: ${w.folder}` : null].filter(Boolean).join(' · ')),
          w.newer ? h('small.warn', `${NEWER}.`) : null,
        ),
        h('span.size', `${w.sizePartial ? 'ponad ' : ''}${fmt.size(w.size)}`),
      );
    }

    const all = h('input', { type: 'checkbox' });
    const count = h('span.dim');
    all.onchange = () => {
      picked.clear();
      if (all.checked) for (const w of usable()) picked.add(w.folder);
      draw();
    };
    function drawCount() {
      const size = usable().filter((w) => picked.has(w.folder)).reduce((sum, w) => sum + (w.size || 0), 0);
      all.checked = usable().length > 0 && picked.size === usable().length;
      all.disabled = working || !usable().length;
      count.textContent = picked.size ? `Zaznaczono: ${picked.size} · ${fmt.size(size)}` : '';
    }

    /** Settings, servers and packs – each one checkbox. */
    function extraRow(key, ic, title, text) {
      return h(
        'label.clean-row.pick-row.bring-extra',
        { 'data-extra': key },
        h('input', { type: 'checkbox', checked: extras[key], disabled: working, onchange: (e) => ((extras[key] = e.target.checked), drawFoot()) }),
        h('div.pic', icon(ic)),
        h('div.grow', h('div.row.title', h('b', title)), h('small', text)),
      );
    }

    function drawMain() {
      const mine = list();
      const rows = [
        at.options ? extraRow('options', 'sliders', 'Ustawienia gry', 'Klawisze, czułość myszy, grafika, dźwięk i język. Obecne ustawienia zostaną obok w pliku options.txt.przed-importem.') : null,
        at.servers ? extraRow('servers', 'server', 'Lista serwerów', `${fmt.count(at.servers, 'serwer', 'serwery', 'serwerów')} – te, które już masz, nie powtórzą się.`) : null,
        at.resourcepacks ? extraRow('resourcepacks', 'image', 'Paczki zasobów', `${fmt.count(at.resourcepacks, 'paczka', 'paczki', 'paczek')} – włączysz je w grze.`) : null,
        at.shaderpacks ? extraRow('shaderpacks', 'sun', 'Shadery', `${fmt.count(at.shaderpacks, 'shader', 'shadery', 'shaderów')} – działają z modem Iris.`) : null,
      ].filter(Boolean);
      clear(
        main,
        at.shared || at.main ? h('p.hint.bring-who', icon('info'), h('span', 'Z tego folderu grają: '), h('b', whoOf(at))) : null,
        at.worlds
          ? [
              h('div.bring-head', h('h3', 'Światy'), mine ? h('label.check', all, 'Zaznacz wszystkie') : null, count),
              h('div.pick-list', !mine ? [1, 2, 3].map(() => h('div.skeleton', { style: { height: '62px' } })) : mine instanceof Error ? HS.empty('warning', 'Nie udało się wczytać światów', mine.message) : mine.map(worldRow)),
            ]
          : null,
        rows.length ? [h('div.bring-head', h('h3', at.worlds ? 'Reszta' : 'Co przenieść')), h('div.pick-list', rows)] : null,
      );
      drawCount();
    }

    function draw() {
      const box = body;
      if (error) clear(box, HS.empty('warning', 'Nie udało się przeszukać folderów', error));
      else if (!places) clear(box, h('div.bring', h('div.bring-side', [1, 2, 3].map(() => h('div.skeleton', { style: { height: '56px' } }))), h('div.bring-main', [1, 2, 3].map(() => h('div.skeleton', { style: { height: '62px' } })))));
      else if (!places.length) clear(box, HS.empty('search', 'Nie znaleziono innego Minecrafta', 'Żaden znany launcher ani klient nie ma nic w swoich zwykłych folderach. Jeśli Twój jest gdzie indziej, wskaż jego folder przyciskiem „Wybierz folder…”.'));
      else {
        drawSide();
        drawMain();
        if (!side.isConnected) clear(box, h('div.bring', side, main));
      }
      drawFoot();
    }

    const body = h('div.bring-body');
    const m = HS.modal({
      title: 'Z innego klienta',
      icon: 'arrow-right-in',
      wide: true,
      body: h(
        'div.form',
        h('p.muted', `Światy, ustawienia i serwery z Lunar Client, Dawn, Badliona, zwykłego Minecrafta i innych launcherów – skopiowane do instancji „${instance.name}”. Oryginały zostają tam, gdzie są, nietknięte.`),
        body,
        h('p.hint', 'Przed kopiowaniem zamknij tamtą grę – otwarty świat mógłby skopiować się niekompletnie.'),
      ),
      foot: [pick, h('span.grow'), cancel, copy],
      onClose: () => bar.stop(),
    });
    m.box.classList.add('bring-modal');
    m.box.insertBefore(bar.el, m.box.querySelector('.modal-foot')); // (always in sight, wherever the list is scrolled)
    cancel.onclick = () => m.close();

    pick.onclick = () =>
      HS.busy(pick, async () => {
        const res = await attempt(() => api.bring.pick(instance.id));
        if (!res) return;
        if (!res.length) return void HS.toast('warning', 'W tym folderze nie ma Minecrafta – ani światów, ani ustawień.', 7000);
        places = [...res, ...(places ?? [])];
        error = null;
        choose(res[0]);
      });

    /** What happened, in short notes. */
    function tell(res, names) {
      if (res.copied.length) {
        const renamed = res.copied.filter((c) => c.folder !== c.source);
        HS.toast(
          'ok',
          `${res.copied.length === 1 ? `Skopiowano świat „${names.get(res.copied[0].source)?.name ?? res.copied[0].source}”` : `Skopiowano ${fmt.count(res.copied.length, 'świat', 'światy', 'światów')}`} do instancji „${instance.name}”.${renamed.length ? ` Nazwa była zajęta, więc folder to: ${renamed.map((c) => `„${c.folder}”`).join(', ')}.` : ''}`,
          7000,
        );
        const newer = res.copied.filter((c) => names.get(c.source)?.newer);
        if (newer.length) HS.toast('warning', res.copied.length === 1 ? `${NEWER}.` : `${newer.length === res.copied.length ? 'Te światy były otwierane' : 'Część skopiowanych światów była otwierana'} w nowszej wersji gry niż Minecraft ${instance.mcVersion} tej instancji – mogą się nie wczytać.`, 9000);
      }
      if (res.options) HS.toast('ok', `Ustawienia gry są w instancji „${instance.name}”.${res.options.backup ? ` Poprzednie zostały w pliku ${res.options.backup}.` : ''}`, 7000);
      if (res.servers) HS.toast('ok', res.servers.added ? `Dodano ${fmt.count(res.servers.added, 'serwer', 'serwery', 'serwerów')} do listy.` : 'Wszystkie te serwery są już na liście.', 6000);
      if (res.packs) HS.toast('ok', res.packs.copied ? `Skopiowano ${fmt.count(res.packs.copied, 'paczkę', 'paczki', 'paczek')}.` : 'Wszystkie te paczki już tu są.', 6000);
      for (const f of res.failed) HS.toast('err', f.error, 8000);
      for (const e of res.errors) HS.toast('err', e, 8000);
    }

    copy.onclick = async () => {
      const place = at;
      const names = new Map((Array.isArray(list()) ? list() : []).map((w) => [w.folder, w]));
      await HS.busy(copy, async () => {
        working = true;
        draw();
        const res = await attempt(() => api.bring.take(instance.id, place.token, { worlds: [...picked], ...extras }));
        working = false;
        if (!res) return draw();
        tell(res, names);
        const some = res.copied.length || res.options || res.servers || res.packs;
        if (some) onDone?.(res);
        if (!res.failed.length && !res.errors.length) return m.close();
        for (const c of res.copied) picked.delete(c.source);
        for (const k of Object.keys(extras)) if (k !== 'options' || res.options) extras[k] = false;
        return draw();
      });
      if (m.box.isConnected) drawFoot(); // (the spinner hands the button back enabled – nothing may be picked any more)
    };

    draw();
    api.bring.list(instance.id).then(
      (res) => {
        places = res;
        if (!m.box.isConnected) return;
        const has = (p) => (focus === 'servers' ? p.servers : focus === 'options' ? p.options : p.worlds);
        if (res.length) choose(res.find(has) ?? res[0]);
        else draw();
      },
      (err) => {
        error = err.message;
        if (m.box.isConnected) draw();
      },
    );
  }

  HS.bringUi = { open };
})();
