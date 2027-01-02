'use strict';
/* Ustawienia – accounts, game window, Java, downloads, Discord, the launcher's look (colour; with Hammer+ themes with a
   moving background for the whole window, any colour, animated and own backgrounds), automatic world backups and the
   cloud (Hammer+), folders, disk space and clean-up, the launcher's own updates, about (with the „BETA” mark and where to report problems).
   Also the switches of the summary after a game, the background check for mod updates and the question before a
   screenshot is uploaded for a link. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  const row = (title, text, ctl) => h('div.set-row', h('div.txt', h('b', title), text ? h('small', text) : null), h('div.ctl', ctl));

  /**
   * Profil gracza: the active account's profile on the website. „Zobacz swój profil” opens it – linked: /profil
   * straight away; not linked yet: the website's one-time link, which on this same computer links the account by
   * itself to the Discord account signed in there (the one the launcher was downloaded with) and goes on to the
   * profile. Back in the launcher the state is asked again when the window gets focus. Linked: the Discord name and
   * „Odłącz”.
   */
  function linkBox(account) {
    const box = h('div.installed-row.link-box');
    let st = null; // { linked, discord } | { error }
    let busy = false;
    const site = String(state.info?.config?.website ?? '').replace(/\/+$/, '');
    const paint = () => {
      const text = busy ? 'Chwilka…' : !st ? 'Sprawdzam profil…' : st.error ? st.error : st.linked ? `Połączone z Discordem: ${st.discord?.name ?? 'Discord'}. Na stronie masz czas gry, wynik FPS i zrzuty.` : 'Na stronie masz swój profil: czas gry, wynik FPS i zrzuty. Konto połączy się z Discordem, którym logujesz się na stronie.';
      clear(
        box,
        h('div.link-icon', st?.linked && st.discord?.avatar ? h('img', { src: st.discord.avatar, alt: '' }) : icon('discord')),
        h('div.grow', h('b', `Profil gracza – ${account.name}`), h('small', text)),
        st?.linked ? h('button.btn.ghost.sm', { disabled: busy, onclick: unlink }, 'Odłącz') : null,
        h('button.btn.primary.sm', { disabled: busy || !st || Boolean(st.error && st.offline) || (st.linked && !site), onclick: st?.linked ? () => HS.open(`${site}/profil`) : link }, icon('user'), 'Zobacz swój profil'),
      );
    };
    const load = async () => {
      try {
        st = await api.social.linkState();
      } catch (err) {
        st = { error: err?.message || 'Strona Hammer Launchera nie odpowiada.', offline: true };
      }
      if (box.isConnected || !st) paint();
    };
    async function link() {
      busy = true;
      paint();
      const ok = await attempt(() => api.social.linkStart());
      busy = false;
      if (ok) HS.toast('ok', 'Otworzyliśmy Twój profil w przeglądarce.', 5000);
      paint();
      if (!ok) return;
      // Back from the browser: the window gets focus again → ask once more.
      const again = () => {
        window.removeEventListener('focus', again);
        if (box.isConnected) load();
      };
      window.addEventListener('focus', again);
    }
    async function unlink() {
      if (!(await HS.confirmDialog({ title: 'Odłączyć Discorda?', text: `Konto ${account.name} zniknie z Twojego profilu na stronie. Możesz je potem połączyć ponownie.`, confirm: 'Odłącz', danger: true }))) return;
      busy = true;
      paint();
      const res = await attempt(() => api.social.unlink(), 'Odłączono.');
      busy = false;
      if (res) st = res;
      paint();
    }
    paint();
    load();
    return box;
  }

  function accountsCard() {
    const card = h('section.card');
    const draw = () => {
      const sel = state.account?.id;
      const active = state.accounts.find((a) => a.id === sel && !a.needsLogin);
      clear(
        card,
        h('div.card-head', icon('users'), h('h2.grow', 'Konta Microsoft'), h('button.btn.primary.sm', { onclick: () => HS.login() }, icon('user-plus'), 'Dodaj konto')),
        state.accounts.length
          ? h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
              state.accounts.map((a) =>
                h(
                  'div.installed-row',
                  { style: a.id === sel ? { borderColor: 'rgba(var(--glow),.5)' } : null },
                  HS.head(a, 40),
                  h('div.grow', HS.raw(h('b', a.name)), h('small', a.needsLogin ? 'Sesja wygasła – zaloguj się ponownie' : `Dodano ${fmt.ago(a.addedAt)}`)),
                  a.needsLogin ? HS.chip('Wymaga logowania', 'warn', 'warning') : a.id === sel ? HS.chip('Aktywne', 'ok', 'check') : h('button.btn.sm', { onclick: () => state.setSettings({ selectedAccount: a.id }).then(() => state.refreshAccounts()) }, 'Używaj'),
                  h(
                    'button.btn.ghost.sm.icon.danger',
                    {
                      title: 'Wyloguj',
                      'aria-label': `Wyloguj ${a.name}`,
                      onclick: async () => {
                        if (!(await HS.confirmDialog({ title: 'Wylogować konto?', text: `Konto ${a.name} zostanie usunięte z launchera. Możesz je potem dodać ponownie.`, confirm: 'Wyloguj', danger: true }))) return;
                        if (await attempt(() => api.accounts.remove(a.id), 'Wylogowano.')) await state.refreshAccounts();
                      },
                    },
                    icon('logout'),
                  ),
                ),
              ),
            )
          : HS.empty('user', 'Brak kont', 'Zaloguj się kontem Microsoft z kupionym Minecraftem: Java Edition.'),
        active ? linkBox(active) : null,
        h('p.hint', { style: { marginTop: '12px' } }, state.info?.secureStorage ? 'Tokeny logowania są zaszyfrowane przez system (Windows DPAPI / pęk kluczy). Launcher nigdy nie widzi Twojego hasła.' : 'Tokeny logowania są zaszyfrowane kluczem launchera. Launcher nigdy nie widzi Twojego hasła.'),
      );
    };
    draw();
    return { el: card, draw };
  }

  /**
   * Język / Language: Polish, English, or the system's language (Polish for a Polish system, English for any other).
   * The choice applies at once: the launcher answers which language that is (and hands the dictionary over), the
   * page switches and the open tab is drawn again, so numbers and dates follow as well.
   */
  const LANGUAGES = [
    { value: 'auto', label: 'Automatycznie (język systemu)' },
    { value: 'pl', label: 'Polski' },
    { value: 'en', label: 'English' },
  ];
  function languageRow() {
    const change = async (value) => {
      if (!(await attempt(() => state.setSettings({ language: value })))) return false;
      const next = await attempt(() => api.i18n.load());
      if (!next) return true;
      window.HS_I18N.use(next.lang, next.dict);
      HS.refreshView();
      return true;
    };
    return row('Język / Language', 'Język launchera. Automatycznie: polski, gdy system jest po polsku – w pozostałych przypadkach angielski.', HS.saved(HS.select(LANGUAGES, state.settings.language ?? 'auto'), change));
  }

  /* ── Motyw launchera (Hammer+): the themes as tiles with a live preview, and the „Ruchome tło” switch ── */
  /**
   * Every theme as a tile with a small moving preview: the theme's background and a tiny window in its colours.
   * Without Hammer+ only „Domyślny” can be picked – the others are dimmed with a padlock and a click on one opens
   * the Hammer+ page, like the capes. `redraw` draws the card again after a pick.
   */
  function themeRows(redraw) {
    const T = window.HS_THEMES;
    const on = HS.plusOn();
    const chosen = HS.themeChosen();
    const pick = (theme) => {
      if (theme.id !== 'default' && !on) return HS.go('plus');
      if (theme.id !== chosen) attempt(() => state.setSettings({ theme: theme.id })).then(redraw);
    };
    const tile = (theme) => {
      const c = theme.colors;
      const locked = theme.id !== 'default' && !on;
      const active = theme.id === chosen;
      const canvas = h('canvas');
      const colours = { '--t-side': T.rgba(c.side, Math.max(0.88, theme.scene.side)), '--t-panel': c.panel, '--t-line': T.rgba(c.line, 0.16), '--t-text': c.text, '--t-muted': c.muted, '--t-accent': c.accent, '--t-accent2': c.accent2, '--t-accent3': c.accent3 };
      const el = h(
        `button.theme-tile${active ? '.on' : ''}${locked ? '.locked' : ''}`,
        { type: 'button', 'data-theme': theme.id, 'aria-pressed': String(active), title: locked ? `„${theme.label}” – motyw Hammer+` : active ? `Motyw „${theme.label}” jest włączony` : `Włącz motyw „${theme.label}”`, onclick: () => pick(theme) },
        h('div.theme-pic', { 'aria-hidden': 'true', style: colours }, h('div.sky', { style: { background: T.previewCss(theme) } }), canvas, h('div.m-side', h('i'), h('i'), h('i')), h('div.m-card', h('i'), h('i'), h('u')), locked ? h('span.theme-lock', icon('lock')) : null),
        h('b.ellipsis', theme.label),
        active ? HS.chip('Włączony', 'gold', 'check') : h('small.ellipsis', locked ? 'Hammer+' : theme.hint),
      );
      window.HS_THEME_FX.preview(canvas, theme.id);
      return el;
    };
    return [
      h('div.set-row', h('div.txt', h('b', 'Motyw', on ? null : HS.plusUi.lockChip()), h('small', 'Kolory całego launchera i ruchome tło za wszystkimi stronami. „Domyślny” to zwykły wygląd z Twoim kolorem.'))),
      h('div.theme-grid', T.THEMES.map(tile)),
      seasonRow(chosen, redraw),
      row('Ruchome tło', 'Tło idzie za myszką, unoszą się iskry i cząsteczki motywu. Tło stoi też samo, gdy grasz, gdy okno jest schowane i gdy system ma ograniczone animacje.', HS.saved(HS.toggle(state.settings.themeMotion !== false), (v) => attempt(() => state.setSettings({ themeMotion: v })))),
      row('Rozmycie szkła', 'Matowe szkło na kartach i menu. Wyłącz na słabym komputerze – launcher będzie lżejszy, a wygląd prawie ten sam.', HS.saved(HS.toggle(state.settings.glassBlur !== false), (v) => attempt(() => state.setSettings({ glassBlur: v })))),
    ];
  }

  /**
   * „Motyw świąteczny”: shown while the shop has the seasonal look on (the admin panel's „Motyw sezonowy”) – the
   * player can turn it off, in the launcher and in Hammer Client's menu. A theme the player picked stays on top.
   */
  function seasonRow(chosen, redraw) {
    if ((state.feed ? state.feed.season : state.settings.season) !== 'christmas') return null;
    const text =
      chosen !== 'default'
        ? 'Śnieg i świąteczny napis w menu Hammer Client. W launcherze zostaje Twój motyw – wybierz „Domyślny”, żeby zobaczyć śnieg i światełka także tutaj.'
        : 'Śnieg, światełka i świąteczne kolory w launcherze i w menu Hammer Client – na czas świąt. Wyłącz, a wróci zwykły wygląd.';
    return row('Motyw świąteczny', text, HS.toggle(state.settings.seasonTheme !== false, (v) => attempt(() => state.setSettings({ seasonTheme: v })).then(redraw)));
  }

  /**
   * Wygląd: the accent colour of the whole launcher (buttons, highlights, progress bars) – six free colours, and
   * with Hammer+ any colour, an animated background, the player's own picture behind the pages and in the game's menus.
   */
  function lookCard() {
    const card = h('section.card');
    let note = null; // why the colour on the screen is not exactly the one that was picked
    const draw = () => {
      const on = HS.plusOn();
      const s = state.settings;
      const themed = HS.themeNow() !== 'default'; // a theme sets its own colours and background (Motywy launchera)
      const festive = themed && HS.themeChosen() === 'default'; // …the seasonal one (Święta), which the player can turn off
      const custom = on && s.accent === 'custom' ? window.HS_THEME.palette(s.accentColor) : null;
      const current = custom ? { value: 'custom', label: 'Własny' } : (HS.ACCENTS.find((a) => a.value === s.accent) ?? HS.ACCENTS[0]);
      const setAccent = (patch) => attempt(() => state.setSettings(patch)).then(draw);
      let own;
      if (on) {
        const picker = h('input', { type: 'color', value: custom ? s.accentColor : '#3de0b4', 'aria-label': 'Własny kolor launchera' });
        picker.addEventListener('input', () => HS.applyTheme(picker.value)); // shown at once, saved when the picker closes
        picker.addEventListener('change', () => {
          note = window.HS_THEME.palette(picker.value)?.adjusted ? 'Ten kolor był za ciemny na ciemne tło launchera – jest trochę rozjaśniony, żeby napisy i przyciski zostały czytelne.' : null;
          setAccent({ accent: 'custom', accentColor: picker.value });
        });
        own = h(`label.swatch.custom${custom ? '.on' : ''}`, { title: 'Własny kolor', style: custom ? { '--c': custom.accent } : null }, icon(custom ? 'check' : 'plus'), picker);
      } else {
        own = h('button.swatch.custom.locked', { type: 'button', title: 'Własny kolor – w Hammer+', 'aria-label': 'Własny kolor – funkcja Hammer+', onclick: () => HS.go('plus') }, icon('lock'));
      }
      const style = on ? s.heroStyle : 'classic';
      const fxPick = h(
        'div.fx-pick',
        HS.FX.map((f) =>
          h(
            `button.fx-tile${f.value === style ? '.on' : ''}`,
            { type: 'button', title: `${f.label} – ${f.hint}`, 'aria-pressed': String(f.value === style), onclick: () => setAccent({ heroStyle: f.value }) },
            h('div.pic', HS.fxLayer(f.value)),
            h('span', f.label),
          ),
        ),
      );
      clear(
        card,
        h('div.card-head', icon('palette'), h('h2', 'Wygląd')),
        languageRow(),
        themeRows(draw),
        row(
          'Kolor launchera',
          festive
            ? 'Świąteczny motyw ustala własne kolory. Wyłącz „Motyw świąteczny” wyżej, żeby wrócić do swojego koloru.'
            : themed
              ? 'Motyw ustala własne kolory. Wybierz motyw „Domyślny”, żeby wrócić do swojego koloru.'
              : on ? 'Przyciski, podświetlenia i paski postępu w Twoim kolorze. Ostatnie kółko to dowolny kolor.' : 'Przyciski, podświetlenia i paski postępu w Twoim kolorze.',
          h(
            'div.swatches',
            h('span.dim', current.label),
            HS.ACCENTS.map((a) =>
              h(`button.swatch${a.value === current.value ? '.on' : ''}`, { type: 'button', title: a.label, 'aria-label': `Kolor: ${a.label}`, 'aria-pressed': String(a.value === current.value), style: { '--c': a.color }, onclick: () => ((note = null), setAccent({ accent: a.value })) }, a.value === current.value ? icon('check') : null),
            ),
            own,
          ),
        ),
        custom && note ? h('p.hint.look-note', note) : null,
        HS.plusUi.row('Animowane tło', themed ? 'Motyw ma własne ruchome tło.' : 'Ruchome tło ekranu Graj i delikatnie za pozostałymi stronami. Wyłącza się samo, gdy system ma ograniczone animacje.', fxPick),
        themed && state.backgroundUrl ? h('p.cloud-note.theme-note', icon('info'), festive ? 'Twoje tło launchera czeka – wróci po świętach albo gdy wyłączysz „Motyw świąteczny”.' : 'Twoje tło launchera czeka – wróci, gdy wybierzesz motyw „Domyślny”.') : null,
        HS.plusUi.backgroundRows(),
      );
      // under a theme the colour and the animated banner rest, dimmed (the theme decides)
      if (themed) for (const ctl of card.querySelectorAll('.swatches, .fx-pick')) (ctl.classList.add('theme-off'), (ctl.inert = true));
    };
    draw();
    return { el: card, draw };
  }

  /** Kopie światów i chmura (Hammer+): automatic backups after each game session and the cloud copy. */
  function plusCard() {
    const on = HS.plusOn();
    const sample = (ic, text) => h('button.btn.sm', { type: 'button' }, icon(ic), text);
    return h(
      'section.card',
      h('div.card-head', icon('archive'), h('h2.grow', 'Kopie światów i chmura'), on ? HS.chip('Hammer+', 'gold', 'check') : null),
      HS.plusUi.autoBackupRow(),
      on
        ? [h('div.sub-head', icon('cloud'), h('div.grow', h('h3', 'Chmura'), h('p.muted', 'Twoje ustawienia na każdym komputerze, na którym masz Hammer Launcher.'))), HS.plusUi.cloudBox()]
        : HS.plusUi.row('Chmura', 'Wygląd launchera i postaci, listy serwerów i układ HUD na każdym Twoim komputerze.', h('div.row', sample('upload', 'Wyślij do chmury'), sample('cloud-down', 'Pobierz z chmury'))),
    );
  }

  /* What the launcher's folder is made of, and what can be freed safely. */
  const PARTS = [
    { key: 'instances', label: 'Instancje', color: 'var(--accent)' },
    { key: 'game', label: 'Pliki gry', color: 'var(--info)' },
    { key: 'java', label: 'Java', color: 'var(--ok)' },
    { key: 'temp', label: 'Cache i logi', color: 'var(--warn)' },
  ];
  // `what` finishes the sentence "Launcher usunie na stałe: …".
  const CLEAN = {
    logs: { title: 'Stare logi i raporty crashy', what: 'stare logi i raporty crashy', hint: (g) => `Starsze niż 7 dni · ${fmt.count(g.count, 'plik', 'pliki', 'plików')}` },
    cache: { title: 'Pamięć podręczna launchera', what: 'pamięć podręczną launchera', hint: () => 'Pliki tymczasowe – launcher pobierze je ponownie, gdy będą potrzebne.' },
    versions: { title: 'Nieużywane wersje gry', what: 'nieużywane wersje gry', hint: (g) => `Nie korzysta z nich żadna instancja: ${g.items.map((i) => i.name).join(', ')}` },
    runtimes: { title: 'Nieużywana Java', what: 'nieużywaną Javę', hint: (g) => `Żadna instancja jej nie potrzebuje: ${g.items.map((i) => (i.java ? `Java ${i.java}` : i.name)).join(', ')}` },
  };
  let diskCache = null; // { at, usage, plan } – switching tabs does not scan the disk again

  function diskCard() {
    const card = h('section.card');
    let usage = null;
    let plan = null;
    let failed = null;
    let alive = true;
    const selected = new Set();

    const usageBox = () => {
      if (!usage) return [h('div.skeleton', { style: { height: '12px' } }), h('div.skeleton', { style: { height: '74px', marginTop: '14px' } })];
      const parts = { instances: usage.instances.reduce((sum, i) => sum + i.size, 0), game: usage.versions + usage.libraries + usage.assets, java: usage.runtime, temp: usage.cache + usage.logs };
      const biggest = Math.max(1, ...usage.instances.map((i) => i.size));
      const shown = usage.instances.slice(0, 6);
      return [
        h('div.disk-bar', PARTS.filter((p) => parts[p.key] > 0).map((p) => h('i', { title: `${p.label}: ${fmt.size(parts[p.key])}`, style: { '--c': p.color, flexGrow: String(parts[p.key]) } }))),
        h('div.disk-legend', PARTS.map((p) => h('span', h('i', { style: { '--c': p.color } }), p.label, h('b', parts[p.key] ? fmt.size(parts[p.key]) : '—')))),
        shown.length
          ? h(
              'div.disk-list',
              shown.map((i) => h('div.disk-item', HS.raw(h('span.ellipsis', i.name)), h('div.progress', h('i', { style: { '--w': `${Math.max(1, Math.round((i.size / biggest) * 100))}%` } })), h('span.size', fmt.size(i.size)))),
              usage.instances.length > shown.length ? h('div.hint', `…i jeszcze ${fmt.count(usage.instances.length - shown.length, 'mniejsza instancja', 'mniejsze instancje', 'mniejszych instancji')}.`) : null,
            )
          : null,
      ];
    };

    const cleanBox = () => {
      if (!plan) return h('div.skeleton', { style: { height: '56px' } });
      if (!plan.groups.length) return null;
      const running = state.running.size > 0;
      const chosen = () => plan.groups.filter((g) => selected.has(g.key));
      const sum = () => chosen().reduce((total, g) => total + g.size, 0);
      const label = h('span');
      const free = h('button.btn.primary', {}, icon('broom'), label);
      // Ticking a box only changes the button – the list is not redrawn, so the keyboard focus stays on the box.
      const sync = () => {
        label.textContent = `Zwolnij ${fmt.size(sum())}`;
        free.disabled = running || !selected.size;
      };
      sync();
      free.onclick = async () => {
        const keys = chosen().map((g) => g.key);
        const what = keys.map((k) => CLEAN[k]?.what ?? k).join(', ');
        const ok = await HS.confirmDialog({ title: `Zwolnić ${fmt.size(sum())}?`, text: `Launcher usunie na stałe: ${what}. Twoje światy, mody i ustawienia zostają, a potrzebne pliki gry pobiorą się ponownie przy starcie.`, confirm: 'Zwolnij miejsce', danger: true });
        if (!ok) return;
        await HS.busy(free, async () => {
          const res = await attempt(() => api.cleanup.apply(keys));
          if (!res) return;
          HS.toast(res.failed ? 'warning' : 'ok', `Zwolniono ${fmt.size(res.freed)}.${res.failed ? ` Nie udało się usunąć ${fmt.count(res.failed, 'elementu', 'elementów', 'elementów')} – mogą być używane przez inny program.` : ''}`, 6000);
          await load(true);
        });
      };
      return [
        h(
          'div.rows',
          plan.groups.map((g) =>
            h(
              'label.clean-row',
              h('input', { type: 'checkbox', checked: selected.has(g.key), onchange: (e) => ((e.target.checked ? selected.add(g.key) : selected.delete(g.key)), sync()) }),
              h('div.grow', h('b', CLEAN[g.key]?.title ?? g.key), h('small.ellipsis', CLEAN[g.key]?.hint(g) ?? '')),
              h('span.size', fmt.size(g.size)),
            ),
          ),
        ),
        h('div.row', { style: { marginTop: '12px' } }, h('span.grow.hint', running ? h('span.warn', 'Zamknij grę, żeby posprzątać – może właśnie używać tych plików.') : 'Usuwane są tylko pliki, które launcher potrafi pobrać ponownie, oraz stare logi.'), free),
      ];
    };

    function draw() {
      clear(
        card,
        h(
          'div.card-head',
          icon('disk'),
          h('h2.grow', 'Miejsce na dysku'),
          usage ? h('span.dim', { style: { fontSize: '12.5px' } }, `Launcher zajmuje ${fmt.size(usage.total)}`) : null,
          h('button.btn.sm.icon', { title: 'Policz ponownie', 'aria-label': 'Policz ponownie', onclick: () => load(true) }, icon('refresh')),
        ),
        failed ? h('p.warn', { style: { fontSize: '13px' } }, `Nie udało się policzyć plików: ${failed}`) : usageBox(),
        h(
          'div.sub-head',
          icon('broom'),
          h('div.grow', h('h3', 'Sprzątanie'), h('p.muted', !plan ? 'Sprawdzam, co można bezpiecznie usunąć…' : plan.groups.length ? `Możesz bezpiecznie zwolnić ${fmt.size(plan.total)}.` : 'Nie ma nic do sprzątania – wszystko, co leży na dysku, jest w użyciu.')),
        ),
        failed ? null : cleanBox(),
      );
    }

    /** Everything that can be freed starts ticked – the player unticks what should stay. */
    const setPlan = (res) => {
      plan = res;
      selected.clear();
      res.groups.forEach((g) => selected.add(g.key));
    };
    const redraw = () => alive && draw();

    async function load(fresh = false) {
      if (!fresh && diskCache && Date.now() - diskCache.at < 60_000) {
        usage = diskCache.usage;
        setPlan(diskCache.plan);
        return redraw();
      }
      usage = null;
      plan = null;
      failed = null;
      redraw();
      try {
        // The plan is quick, the sizes of big folders take a moment – each part shows up when it is ready.
        await Promise.all([api.cleanup.plan().then((res) => (setPlan(res), redraw())), api.cleanup.usage().then((res) => ((usage = res), redraw()))]);
        diskCache = { at: Date.now(), usage, plan };
      } catch (err) {
        failed = err?.message ?? 'nieznany błąd';
      }
      return redraw();
    }
    load();
    return { el: card, draw: () => plan && redraw(), stop: () => (alive = false) };
  }

  /**
   * „Dźwięk i powiadomienia”: the launcher's own music (js/sound.js) – on / off and how loud –, the soft button sounds,
   * and the note when a friend starts playing (main.js → friendWatch). Drawn again when the settings change (the
   * speaker in the title bar mutes everything).
   */
  function soundCard() {
    const set = (patch) => attempt(() => state.setSettings(patch));
    const card = h('section.card.sound-card');
    const volVal = h('b.go-value');
    const vol = HS.range(h('input', { type: 'range', min: 0, max: 100, step: 5, 'aria-label': 'Głośność muzyki', style: { width: '170px' } }));
    /** The slider as it is saved. */
    const showVol = () => {
      vol.value = state.settings.musicVolume ?? 25;
      volVal.textContent = `${vol.value}%`;
      vol.style.setProperty('--p', `${vol.value}%`);
    };
    const saveVol = HS.debounce(async () => (await set({ musicVolume: Number(vol.value) })) || showVol(), 180); // (heard while it is dragged)
    vol.addEventListener('input', () => {
      volVal.textContent = `${vol.value}%`;
      saveVol();
    });
    let drawn = '';
    const draw = () => {
      const s = state.settings;
      const muted = s.soundMuted === true;
      // the slider follows a change from elsewhere – not while the player drags it
      if (document.activeElement !== vol) showVol();
      vol.disabled = s.musicOn === false;
      // the rows are drawn again only when a switch changed (a redraw would drop the slider out of the player's hand)
      const look = JSON.stringify([muted, s.musicOn, s.uiSounds, s.friendNotify, s.giftNotify, s.wishNotify, s.chatNotify, s.chatPreview]);
      if (look === drawn) return;
      drawn = look;
      clear(
        card,
        h('div.card-head', icon('volume'), h('h2.grow', 'Dźwięk i powiadomienia'), muted ? HS.chip('Wyciszony', 'warn', 'volume-off') : null),
        muted ? h('div.sound-muted', icon('volume-off'), h('span.grow', 'Dźwięk jest wyciszony głośnikiem na górnym pasku.'), h('button.btn.sm.primary', { type: 'button', onclick: () => set({ soundMuted: false }) }, icon('volume'), 'Włącz dźwięk')) : null,
        row('Muzyka w launcherze', 'Spokojna muzyka zrobiona dla Hammer Launchera. Cichnie, gdy grasz, i gdy okno jest schowane.', HS.saved(HS.toggle(s.musicOn !== false), (v) => set({ musicOn: v }))),
        row('Głośność muzyki', 'Jak głośno gra muzyka launchera.', h('div.row', vol, volVal)),
        row('Dźwięki przycisków', 'Ciche kliknięcia i delikatny dźwięk przy dużych przyciskach.', HS.saved(HS.toggle(s.uiSounds !== false), (v) => set({ uiSounds: v }))),
        row(
          'Znajomy wszedł do gry',
          'Okienko w rogu ekranu z cichym dźwiękiem, gdy ktoś ze znajomych zacznie grać – także nad grą na pełnym ekranie (np. CS), bez zabierania jej myszki. Najwyżej raz na kilka minut od jednej osoby. Launcher musi działać w tle (zasobnik obok zegara).',
          HS.saved(HS.toggle(s.friendNotify !== false), (v) => set({ friendNotify: v })),
        ),
        row('Taniej z listy życzeń', 'Okienko w rogu ekranu, gdy rzecz z Twojej listy życzeń w Sklepie kosztuje mniej – raz na każdą obniżkę.', HS.saved(HS.toggle(s.wishNotify !== false), (v) => set({ wishNotify: v }))),
        row('Prezent od Hammer Launchera', 'Okienko w rogu ekranu, gdy dostaniesz prezent: rzecz, młotki albo Hammer+ – także nad grą. Bez niego prezent i tak będzie na Twoim koncie.', HS.saved(HS.toggle(s.giftNotify !== false), (v) => set({ giftNotify: v }))),
        row('Nowa wiadomość na czacie', 'Okienko w rogu ekranu, gdy napisze do Ciebie znajomy albo ktoś z grupy. W grze z Hammer Client pokazuje ją sama gra. Pojedynczą rozmowę wyciszysz w Czacie.', HS.saved(HS.toggle(s.chatNotify !== false), (v) => set({ chatNotify: v }))),
        s.chatNotify !== false ? row('Pokazuj treść wiadomości', 'Wyłącz, a powiadomienie powie tylko, kto napisał – przydatne, gdy nagrywasz albo streamujesz.', HS.saved(HS.toggle(s.chatPreview !== false), (v) => set({ chatPreview: v }))) : null,
      );
    };
    draw();
    return { el: card, draw };
  }

  /*
   * The categories of the page, in the order of the list on the left: `title` is the heading of the category's card,
   * `rows` every setting in it – [title, words nobody sees that Szukaj also matches]. A setting added to a card goes
   * here too (test/renderer-layout.test.js compares the page with this table). No key of the settings is named here:
   * the table is only about where things are.
   */
  const CATS = [
    { id: 'accounts', icon: 'users', title: 'Konta Microsoft', words: 'konto logowanie wyloguj account login', rows: [['Profil gracza', 'discord profil strona']] },
    {
      id: 'game',
      icon: 'monitor',
      title: 'Gra',
      words: 'okno gry game',
      rows: [['Wygląd menu w grze', 'customowy klasyczny hud ekran serwery ustawienia esc vanilla menu'], ['Rozdzielczość okna', 'rozmiar szerokosc wysokosc'], ['Pełny ekran', 'fullscreen'], ['Pełny ekran bez ramki', 'borderless okno czat live stream obs alt tab windowed'], ['Po uruchomieniu gry', 'ukryj zasobnik minimalizuj'], ['Zamknij launcher po wyjściu z gry'], ['Wersje snapshot', 'testowe wersje'], ['Muzyka w grze', 'spotify youtube piosenka tekst karaoke co teraz gra'], ['Serwer specjalny na liście', 'partner serwery multiplayer lista'], ['Status w Discordzie', 'rich presence rpc'], ['Tryb laptopa', 'bateria laptop'], ['Moc trybu laptopa', 'bateria oszczedzanie'], ['Podsumowanie po grze', 'sesja czas gry']],
    },
    { id: 'clips', icon: 'video', title: 'Klipy z gry', words: 'klip film wideo nagrywanie replay clip f8 tiktok', rows: [['Nagrywaj klipy', 'klip film wideo replay f8 dlugosc jakosc 1080p 720p dzwiek discord']] },
    { id: 'java', icon: 'java', title: 'Java i pamięć', words: 'ram jvm', rows: [['Domyślna pamięć RAM', 'ram pamiec'], ['Domyślne flagi Javy', 'g1gc zgc jvm'], ['Własne argumenty Javy', 'jvm args'], ['Własna Java', 'sciezka java path']] },
    { id: 'sound', icon: 'volume', title: 'Dźwięk i powiadomienia', words: 'muzyka glosnosc sound', rows: [['Muzyka w launcherze'], ['Głośność muzyki'], ['Dźwięki przycisków', 'klikniecia'], ['Znajomy wszedł do gry', 'powiadomienie okienko'], ['Prezent od Hammer Launchera', 'powiadomienie okienko mlotki'], ['Taniej z listy życzeń', 'zyczenia przecena promocja sklep'], ['Nowa wiadomość na czacie', 'czat powiadomienie wycisz'], ['Pokazuj treść wiadomości', 'czat powiadomienie streamer']] },
    { id: 'files', icon: 'download', title: 'Pobieranie i pliki', words: 'folder dysk download', rows: [['Równoległe pobierania', 'szybkosc pobierania'], ['Sprawdzaj aktualizacje modów w tle'], ['Folder launchera', 'gdzie sa pliki'], ['Pytaj przed udostępnieniem zrzutu ekranu', 'link galeria']] },
    {
      id: 'look',
      icon: 'palette',
      title: 'Wygląd',
      words: 'kolor motyw jezyk tlo look theme language',
      rows: [['Język / Language', 'polski angielski english jezyk'], ['Motyw', 'theme nether ocean kolory'], ['Motyw świąteczny', 'swieta snieg'], ['Ruchome tło', 'czasteczki animacje iskry scena'], ['Rozmycie szkła', 'blur przezroczystosc szklo glass lekki'], ['Kolor launchera', 'akcent pomaranczowy niebieski'], ['Animowane tło', 'zorza kuznia gwiazdy'], ['Własne tło launchera', 'obrazek zdjecie'], ['Tło menu w grze', 'hammer client obraz']],
    },
    { id: 'backup', icon: 'archive', title: 'Kopie światów i chmura', words: 'backup cloud', rows: [['Automatyczne kopie światów', 'backup kopia zapasowa'], ['Chmura', 'synchronizacja cloud']] },
    { id: 'disk', icon: 'disk', title: 'Miejsce na dysku', words: 'zwolnij miejsce cache', rows: [['Sprzątanie', 'usun stare logi cache zwolnij']] },
    { id: 'updates', icon: 'arrow-up', title: 'Aktualizacje launchera', words: 'update nowa wersja', rows: [['Aktualizuj automatycznie'], ['Uruchamiaj razem z Windows', 'autostart'], ['Zamknięcie okna zostawia launcher w tle', 'zasobnik tray']] },
    { id: 'about', icon: 'info', title: 'O launcherze', words: 'wersja samouczek strona about', rows: [] },
  ];
  let live = null; // the page while it is open: { show, reveal }
  let wanted = null; // asked for before the page was drawn: { title, cat }

  function render(root) {
    const acc = accountsCard();
    const sound = soundCard();
    const look = lookCard();
    const disk = diskCard();
    const updates = HS.updateUi.settingsCard();
    const s = () => state.settings;
    const set = (patch) => attempt(() => state.setSettings(patch));

    const res = s().resolution ?? {};
    const w = h('input.input', { type: 'number', min: 640, max: 7680, value: res.width ?? 1280, style: { width: '96px' } });
    const hh = h('input.input', { type: 'number', min: 480, max: 4320, value: res.height ?? 720, style: { width: '96px' } });
    // (the launcher keeps the window between 640×480 and 7680×4320 – the field shows what it saved, not the 100 that was typed)
    for (const [input, key] of [[w, 'width'], [hh, 'height']]) HS.saved(input, async (n) => (await set({ resolution: { ...s().resolution, [key]: n } }))?.resolution?.[key]);

    const ramVal = h('b', { style: { minWidth: '64px', textAlign: 'right' } });
    const ram = HS.range(h('input', { type: 'range', min: 1024, max: 16384, step: 512, value: s().memoryMb ?? 4096, style: { width: '170px' } }));
    const showRam = () => (ramVal.textContent = s().memoryMb == null ? 'auto' : fmt.mb(Number(ram.value)));
    ram.addEventListener('input', () => {
      ramVal.textContent = fmt.mb(Number(ram.value));
    });
    HS.saved(ram, (mb) => set({ memoryMb: mb }));
    const autoRam = HS.saved(HS.toggle(s().memoryMb == null), async (v) => {
      const ok = await set({ memoryMb: v ? null : Number(ram.value) });
      ram.disabled = s().memoryMb == null;
      showRam();
      return ok;
    });

    const javaInput = h('input.input', { value: s().javaPath ?? '', placeholder: 'Automatycznie (zalecane)', style: { width: '260px' }, onchange: (e) => set({ javaPath: e.target.value }) });

    // „Pobieranie i pliki”: its last row only exists when a host for screenshot links is configured.
    const filesCard = h(
      'section.card',
      h('div.card-head', icon('download'), h('h2', 'Pobieranie i pliki')),
      row('Równoległe pobierania', 'Więcej = szybciej na dobrym łączu.', HS.saved(HS.select([4, 8, 16, 32, 48].map((n) => ({ value: n, label: `${n}` })), s().concurrentDownloads), (v) => set({ concurrentDownloads: Number(v) }))),
      row('Sprawdzaj aktualizacje modów w tle', 'Przy starcie launchera i co 6 godzin. O nowych wersjach powie ekran Graj i znaczek przy instancji – nic nie instaluje się samo.', HS.saved(HS.toggle(s().modUpdateCheck !== false), (v) => set({ modUpdateCheck: v }))),
      row('Folder launchera', state.info?.root ?? '', h('button.btn', { onclick: () => attempt(() => api.app.openFolder(null)) }, icon('folder'), 'Otwórz')),
    );
    let alive = true;
    api.gallery
      .shareInfo()
      .then((info) => {
        if (!alive || !info?.available) return;
        filesCard.append(row('Pytaj przed udostępnieniem zrzutu ekranu', `„Udostępnij link” w Galerii wysyła zrzut do zewnętrznego serwisu (${info.service}). Launcher najpierw wyjaśnia, co to znaczy, i pyta o zgodę.`, HS.saved(HS.toggle(s().screenshotShareAsk !== false), (v) => set({ screenshotShareAsk: v }))));
      })
      .catch(() => {});
    // „O launcherze” in a beta build: one quiet line with the way to our Discord (the invitation the launcher already knows).
    const betaNote = HS.isBeta() ? h('p.hint.beta-note', 'Wersja beta – jeśli coś nie działa, daj nam znać na Discordzie.') : null;
    if (betaNote) {
      HS.community.discord().then((d) => {
        if (alive && d?.url && !d.invalid) betaNote.append(' ', h('button.link', { type: 'button', onclick: () => HS.open(d.url) }, icon('discord'), 'Dołącz do Discorda'));
      });
    }
    const jvmArgs = h('textarea.input', { rows: 2, value: s().customJvmArgs ?? '', placeholder: 'np. -XX:+UseLargePages', onchange: (e) => set({ customJvmArgs: e.target.value }) });

    const menus = gameMenus();
    // (switched on, the second one brings the first along – and both follow a change made in the game)
    const frameOf = (b) => (b?.on ? 'always' : b?.never ? 'never' : 'live'); // (the same three as in src/main/gamewindow.js)
    const full = HS.toggle(res.fullscreen);
    const bare = HS.select([{ value: 'live', label: 'Tylko na live (samo)' }, { value: 'always', label: 'Zawsze' }, { value: 'never', label: 'Nigdy' }], frameOf(s().borderless));
    const drawWindow = () => {
      full.querySelector('input').checked = Boolean(s().resolution?.fullscreen);
      bare.value = frameOf(s().borderless);
    };
    const clips = HS.clipsUi.card(row);
    const gameCard = h(
      'section.card',
      h('div.card-head', icon('monitor'), h('h2', 'Gra')),
      menus.el,
      row('Rozdzielczość okna', 'Rozmiar okna gry przy starcie.', h('div.row', w, h('span.dim', '×'), hh)),
      row('Pełny ekran', 'Uruchamiaj grę od razu na pełnym ekranie.', HS.saved(full, (v) => set({ resolution: { ...s().resolution, fullscreen: v } }))),
      row('Pełny ekran bez ramki', 'Gra dalej zajmuje cały ekran, ale okienka „zawsze na wierzchu” – na przykład czat z live’a – zostają nad nią, a gra nie chowa się, gdy klikniesz Discorda. „Tylko na live” włącza się samo, gdy działa TikTok LIVE Studio, OBS albo podobny program. Działa z Hammer Client, to samo zmienisz w grze. Czatu dalej nie widać? Odepnij go w programie do live’a jeszcze raz.', HS.saved(bare, (v) => set({ borderless: { on: v === 'always', never: v === 'never' }, ...(v === 'always' && { resolution: { ...s().resolution, fullscreen: true } }) }))),
      row('Po uruchomieniu gry', 'Ukryty launcher czeka w zasobniku obok zegara i wraca po wyjściu z gry.', HS.saved(HS.select([{ value: 'hide', label: 'Ukryj do zasobnika' }, { value: 'minimize', label: 'Zminimalizuj' }, { value: 'keep', label: 'Zostaw otwarty' }], s().afterLaunch), (v) => set({ afterLaunch: v }))),
      row('Zamknij launcher po wyjściu z gry', 'Gdy wyjdziesz z gry, launcher zamknie się sam – nie zostanie w tle.', HS.saved(HS.toggle(s().closeOnExit), (v) => set({ closeOnExit: v }))),
      row('Wersje snapshot', 'Pokazuj testowe wersje Minecrafta przy tworzeniu instancji.', HS.saved(HS.toggle(s().showSnapshots), (v) => set({ showSnapshots: v }))),
      row('Status w Discordzie', 'Pokaż znajomym, że grasz przez Hammer Launcher.', HS.saved(HS.toggle(s().discordRpc), (v) => set({ discordRpc: v }))),
      row('Muzyka w grze', 'Hammer Client pokazuje w grze piosenkę, która leci na Twoim komputerze (Spotify, YouTube, Apple Music…), i jej tekst. Launcher pyta o nią Windowsa tylko wtedy, gdy grasz. Do internetu wychodzą tylko tytuł, wykonawca, album i długość piosenki – żeby znaleźć tekst w bibliotece lrclib.net.', HS.saved(HS.toggle(s().musicInGame !== false), (v) => set({ musicInGame: v }))),
      row('Serwer specjalny na liście', 'Serwer partnera Hammer Launchera (ten w złotym polu) dopisuje się raz do listy serwerów w grze. Usunięty stamtąd sam nie wraca.', HS.saved(HS.toggle(s().specialServers !== false), (v) => set({ specialServers: v }))),
      row('Tryb laptopa', 'Gdy laptop działa na baterii, gra dostaje lżejszą grafikę (limit FPS, mniejszy zasięg widzenia), a na zasilaczu wracają Twoje ustawienia. Wyłączony: launcher niczego nie zmienia, a Twoje ustawienia wracają od razu – także w otwartej grze.', HS.saved(HS.toggle(s().laptopMode !== false), (v) => set({ laptopMode: v }))),
      row('Moc trybu laptopa', 'Ile launcher oszczędza na baterii: Lekki – do 60 FPS, Oszczędny – do 40 FPS i bez shaderów, Maks. bateria – do 30 FPS, najkrótszy zasięg widzenia i bez shaderów.', HS.saved(HS.select([{ value: 'light', label: 'Lekki (do 60 FPS)' }, { value: 'saver', label: 'Oszczędny (do 40 FPS)' }, { value: 'max', label: 'Maks. bateria (do 30 FPS)' }], s().laptopLevel ?? 'light'), (v) => set({ laptopLevel: v }))),
      row('Podsumowanie po grze', 'Po wyjściu z gry ekran Graj pokazuje, ile trwała sesja, łączny czas w instancji i zrobione zrzuty ekranu.', HS.saved(HS.toggle(s().playSummary !== false), (v) => set({ playSummary: v }))),
    );
    const javaCard = h(
      'section.card',
      h('div.card-head', icon('java'), h('h2', 'Java i pamięć')),
      row(
        'Domyślna pamięć RAM',
        'Automatycznie launcher dobiera RAM do komputera i liczby modów.',
        h(
          'div.row',
          autoRam,
          h('span.dim', { style: { fontSize: '12px' } }, 'auto'),
          ram,
          ramVal,
        ),
      ),
      row('Domyślne flagi Javy', 'Launcher dopasowuje je do Javy każdej instancji (8, 17, 21 albo 25).', HS.saved(HS.select([{ value: 'recommended', label: 'Zalecane – dobiera launcher' }, { value: 'zgc', label: 'ZGC – mniej przycięć (Java 21+)' }, { value: 'g1', label: 'G1GC – lżejszy dla procesora' }, { value: 'vanilla', label: 'Domyślne Mojang' }, { value: 'custom', label: 'Własne' }], s().jvmPreset), (v) => set({ jvmPreset: v }))),
      row('Własne argumenty Javy', 'Używane przy flagach „Własne”.', jvmArgs),
      row('Własna Java', 'Zostaw puste – launcher pobierze właściwą Javę dla każdej wersji.', javaInput),
    );
    const aboutCard = h(
      'section.card',
      h('div.card-head', icon('info'), h('h2', 'O launcherze')),
      h(
        'div.row',
        { style: { gap: '16px' } },
        h('img', { src: 'assets/hammer-mark.png', alt: '', style: { width: '56px', height: '56px' } }),
        h('div.grow', h('h3', `${state.info?.config?.name ?? 'Hammer Launcher'} ${state.info?.version ?? ''}`, HS.betaPill()), h('p.muted', 'Szybki launcher Minecrafta z modami i optymalizacją. Mody i paczki pochodzą z Modrinth. Minecraft jest znakiem towarowym Mojang Studios – launcher nie jest z nim powiązany.'), betaNote, h('div.dev-credit', 'by HammerShop', h('i.tb-slash', { 'aria-hidden': 'true' }), h('span', 'developed by ', h('strong', '120FpsPlayer')))),
        h(
          'div.tour-about-acts',
          h('button.btn', { type: 'button', title: 'Obejrzyj jeszcze raz, gdzie co jest w launcherze', onclick: () => HS.tourUi.replay() }, icon('compass'), 'Pokaż samouczek'),
          h('button.btn', { type: 'button', title: 'Wszystkie skróty klawiszowe launchera (klawisz ?)', onclick: () => HS.paletteUi.shortcuts() }, icon('keyboard'), 'Skróty klawiszowe'),
          state.info?.config?.website ? h('button.btn', { onclick: () => HS.open(state.info.config.website) }, icon('globe'), 'Strona') : null,
        ),
      ),
    );

    /* The categories: one card each, picked from the list on the left – or found with the search field. */
    const cards = { accounts: acc.el, game: gameCard, clips: clips.el, java: javaCard, sound: sound.el, files: filesCard, look: look.el, backup: plusCard(), disk: disk.el, updates: updates.el, about: aboutCard };
    for (const [id, el] of Object.entries(cards)) el.dataset.cat = id;
    // ('all' = „Wszystkie naraz”: every card one under another, the page as it was before the categories)
    let cat = HS.remember('settings.cat') === 'all' || CATS.some((c) => c.id === HS.remember('settings.cat')) ? HS.remember('settings.cat') : CATS[0].id;
    const search = h('input.input', { type: 'search', placeholder: 'Szukaj ustawienia…', spellcheck: false, autocomplete: 'off', maxLength: 60, 'aria-label': 'Szukaj ustawienia' });
    const catList = h('nav.set-cats', { 'aria-label': 'Kategorie ustawień' });
    const none = h('div.card.set-none', { hidden: true }, HS.empty('search', 'Nic nie znaleziono', 'Spróbuj innego słowa – na przykład „RAM”, „język” albo „dźwięk”.', h('button.btn', { type: 'button', onclick: () => ((search.value = ''), sync(), search.focus()) }, icon('close'), 'Wyczyść szukanie')));
    const pane = h('div.settings', Object.values(cards), none);
    const UNITS = '.set-row, .sub-head, .clean-row, .link-box';

    /** The page as it should be now: one category, or – while something is typed – every card with a hit. */
    /** The words nobody sees that also find a row („fullscreen” → „Pełny ekran”) – the ones Szukaj uses (CATS). */
    const hidden = (id, unit) => {
      const name = unit.querySelector('.txt b, h3, b')?.textContent.trim() ?? '';
      // (the longest name that fits: „Pełny ekran bez ramki” begins like „Pełny ekran”)
      const fits = CATS.find((c) => c.id === id).rows.filter(([title]) => name.startsWith(title) || window.HS_I18N.readings(title).some((t) => name.startsWith(t)));
      const row = fits.sort((a, b) => b[0].length - a[0].length)[0];
      return row?.[1] ?? '';
    };
    function sync() {
      const q = search.value.trim();
      const hits = {};
      // a short word that stands somewhere by itself („RAM”) is not looked for inside of longer ones („ramki”)
      const word = q.toLowerCase();
      const says = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(word);
      const texts = (id, unit) => [unit.textContent, hidden(id, unit)];
      const alone = q.length > 0 && q.length <= 4 && Object.entries(cards).some(([id, el]) => [...el.querySelectorAll(UNITS)].some((u) => texts(id, u).some(says)));
      pane.classList.toggle('searching', Boolean(q));
      for (const [id, el] of Object.entries(cards)) {
        const whole = q ? HS.fuzzy(q, el.querySelector('.card-head h2')?.textContent ?? '') >= 55 : false;
        let found = 0;
        for (const unit of el.querySelectorAll(UNITS)) {
          const hit = Boolean(q) && !whole && (alone ? texts(id, unit).some(says) : Math.max(...texts(id, unit).map((t) => HS.fuzzy(q, t))) >= 55);
          unit.classList.toggle('hit', hit);
          if (hit) found += 1;
        }
        hits[id] = whole ? -1 : found;
        el.classList.toggle('no-dim', !q || whole);
        el.hidden = q ? !whole && !found : cat !== 'all' && id !== cat;
      }
      none.hidden = !q || Object.values(hits).some(Boolean);
      clear(
        catList,
        CATS.map((c) =>
          h(
            `button.set-cat${!q && c.id === cat ? '.on' : ''}${q && !hits[c.id] ? '.off' : ''}`,
            { type: 'button', 'aria-current': !q && c.id === cat ? 'true' : null, dataset: { cat: c.id }, onclick: () => show(c.id) },
            icon(c.icon),
            h('span.ellipsis', c.title),
            q && hits[c.id] > 0 ? h('i.set-cat-n', String(hits[c.id])) : null,
          ),
        ),
        h(`button.set-cat.set-all${!q && cat === 'all' ? '.on' : ''}`, { type: 'button', 'aria-current': !q && cat === 'all' ? 'true' : null, title: 'Cała strona ustawień, jedna karta pod drugą.', dataset: { cat: 'all' }, onclick: () => show('all') }, icon('layers'), h('span.ellipsis', 'Wszystkie naraz')),
      );
    }
    /** Opens one category (and leaves the search). */
    function show(id, { top = true } = {}) {
      if (id !== 'all' && !cards[id]) return;
      cat = HS.remember('settings.cat', id);
      search.value = '';
      sync();
      if (top) root.scrollTo?.({ top: 0, behavior: 'instant' });
    }
    /** Opens the category of one setting and lights the setting up – for Szukaj (views/palette.js). */
    function reveal(title, id) {
      show(cat === 'all' ? 'all' : id, { top: false });
      const names = [title, ...window.HS_I18N.readings(title)];
      const name = [...cards[id].querySelectorAll('.set-row .txt b, .sub-head h3, .link-box b')].find((el) => names.some((n) => el.textContent.trim().startsWith(n)));
      HS.paletteUi.flash(name?.closest('.set-row, .sub-head, .link-box') ?? cards[id]);
    }
    search.addEventListener('input', sync);
    // A card that draws itself again while something is typed (a switch flipped, the disk counted): its hits are marked anew.
    const redrawn = new MutationObserver(HS.debounce(() => search.value.trim() && sync(), 60));
    redrawn.observe(pane, { childList: true, subtree: true });
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !search.value) return;
      e.stopPropagation();
      search.value = '';
      sync();
    });

    clear(
      root,
      h(
        'div.page.settings-page',
        HS.pageHead({ icon: 'gear', title: 'Ustawienia', text: 'Domyślne ustawienia dla wszystkich instancji. Każdą instancję możesz też dostroić osobno.', actions: h('div.search.set-search', icon('search'), search) }),
        h('div.set-layout', catList, pane),
      ),
    );
    sync();
    live = { show, reveal };
    if (wanted) {
      const { title, cat: id } = wanted;
      wanted = null;
      if (title) reveal(title, id);
      else show(id);
    }
    ram.disabled = s().memoryMb == null;
    showRam();
    let season = state.feed?.season ?? null;
    const seasonChanged = (feed) => feed?.season !== season && ((season = feed?.season ?? null), look.draw()); // the „Motyw świąteczny” row comes and goes with the shop's switch
    const offs = [bus.on('accounts', acc.draw), bus.calm('game', disk.draw), bus.calm('feed', seasonChanged), bus.on('settings', sound.draw), bus.on('settings', drawWindow), bus.calm('settings', () => menus.el.isConnected && menus.draw())];
    return () => {
      alive = false;
      live = null;
      redrawn.disconnect();
      disk.stop();
      updates.stop();
      offs.forEach((f) => f());
    };
  }

  /**
   * „Wygląd menu w grze”: the two looks of the game's own menus as pictures (gamemenus.js) – our own screens, or the arrangement of
   * Minecraft in the Hammer style. The same choice stands in the game's panel, and what was picked last counts; single screens
   * switched by hand there = „own”: neither tile is lit, a line says so.
   */
  const MENUS = [
    { id: 'hammer', label: 'Customowy', hint: 'Własne ekrany Hammera: serwery, światy, ustawienia i Esc' },
    { id: 'classic', label: 'Klasyczny', hint: 'Układ jak w Minecrafcie, w kolorach i szkle Hammera' },
  ];
  function gameMenus() {
    const box = h('div.menu-pick');
    function draw() {
      const now = state.settings.gameMenus?.style ?? 'hammer';
      clear(box,
        h('div.set-row', h('div.txt', h('b', 'Wygląd menu w grze'), h('small', 'Jak wyglądają „Wiele graczy”, „Jeden gracz”, ustawienia i menu Esc w grze z Hammer Client. To samo zmienisz w grze: Hammer Mody → Ustawienia. Działa od razu, także w otwartej grze.'))),
        h('div.menu-grid', { role: 'group', 'aria-label': 'Wygląd menu w grze' },
          MENUS.map((m) => {
            const on = m.id === now;
            return h(`button.menu-tile${on ? '.on' : ''}`,
              { type: 'button', 'data-menus': m.id, 'aria-pressed': String(on), title: on ? `„${m.label}” jest włączony` : `Włącz „${m.label}”`, onclick: () => !on && attempt(() => state.setSettings({ gameMenus: { style: m.id } })).then(draw) },
              h('img', { src: `assets/menus/${m.id}.webp`, alt: '', loading: 'lazy' }),
              h('b', m.label),
              h('small', m.hint),
              on ? HS.chip('Włączony', 'gold', 'check') : h('span.menu-off', 'Wybierz'));
          })),
        now === 'own' ? h('p.hint', 'W grze masz własny zestaw: część ekranów customowa, część klasyczna. Kliknij jeden z obrazków, a wszystkie będą takie same.') : null);
    }
    draw();
    return { el: box, draw };
  }

  /** Ustawienia from elsewhere: a category (`show`), or one setting lit up (`reveal`) – the page opens when it is not. */
  const ask = (title, cat) => {
    if (cat !== 'all' && !CATS.some((c) => c.id === cat)) return HS.go('settings');
    if (live && HS.nav.current() === 'settings') return title ? live.reveal(title, cat) : live.show(cat);
    wanted = { title, cat };
    HS.go('settings');
  };
  HS.settingsUi = {
    CATS,
    show: (cat) => ask(null, cat),
    reveal: (title, cat = CATS.find((c) => c.title === title || c.rows.some((r) => r[0] === title))?.id) => ask(title, cat),
    /** Everything Szukaj can find here: the categories and their settings – { cat, catTitle, icon, title, words }. */
    index: () => CATS.flatMap((c) => [{ cat: c.id, catTitle: 'Ustawienia', icon: c.icon, title: c.title, words: c.words }, ...c.rows.map(([title, words]) => ({ cat: c.id, catTitle: c.title, icon: c.icon, title, words: words ?? '' }))]),
  };
  HS.views.settings = { title: 'Ustawienia', icon: 'gear', render };
})();
