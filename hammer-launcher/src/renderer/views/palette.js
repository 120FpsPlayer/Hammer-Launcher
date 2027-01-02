'use strict';
/* Szukaj – the command palette (Ctrl+K, or the „Szukaj…” field in the title bar): one field that finds everything in
   the launcher and does it – pages and their tabs, instances (open, or play with Ctrl+Enter), the servers of the
   selected instance, friends, single settings and actions („Zoptymalizuj wszystko”, „Nowa instancja”, the codes…).
   Keyboard first: ↑ ↓ pick, Enter does it, Tab walks the filter, Esc closes. The matching is HS.fuzzy (core.js): no
   Polish marks needed, words in any order, letters in order as a last resort.
   Also here: the sheet with every keyboard shortcut (the „?” key, the „Skróty” link under the account). */

(() => {
  const { api, h, clear, icon, bus, state } = HS;

  /* ── what can be found ── */
  // Words nobody sees: other names players use for a page, so „fps”, „skin” or „logi” find it too.
  const PAGE_WORDS = {
    home: 'start glowna play home',
    instances: 'wersje minecraft profile paczki instances',
    servers: 'ip multiplayer serwer adres servers',
    host: 'hosting wlasny serwer postaw serwer aternos playit pluginy paper host',
    friends: 'znajomy zaproszenia kumple friends',
    chat: 'wiadomosci pisz napisz grupa rozmowa komunikator chat messages',
    mods: 'modrinth mod paczki tekstur shadery resource pack mods',
    worlds: 'swiat save kopie backup mapy worlds',
    gallery: 'zrzuty ekranu screenshot screeny zdjecia gallery',
    optimize: 'fps wydajnosc lagi tnie ram java grafika laptop bateria optimization boost',
    skin: 'skin skorki peleryna cape kosmetyki szafa skrzydla zwierzak emotki',
    shop: 'mlotki kup hammer+ oferty kody shop',
    console: 'logi log crash blad console',
    settings: 'opcje konto jezyk motyw settings',
  };
  const KINDS = { page: 'Strona', instance: 'Instancja', server: 'Serwer', friend: 'Znajomy', setting: 'Ustawienie', action: 'Akcja' };
  const FILTERS = [
    ['all', 'Wszystko', 'search'],
    ['page', 'Strony', 'compass'],
    ['instance', 'Instancje', 'cubes'],
    ['server', 'Serwery', 'server'],
    ['friend', 'Znajomi', 'users'],
    ['setting', 'Ustawienia', 'gear'],
    ['action', 'Akcje', 'bolt'],
  ];
  const loaderOf = (i) => (i.loader !== 'vanilla' ? ` · ${HS.LOADERS[i.loader]?.name ?? i.loader}` : '');

  /**
   * Opens a page and lights up one card of it – the one whose heading starts with `title`. The page may still be
   * loading: the card is looked for a little while, and when it never comes the page itself is the answer.
   */
  function showCard(view, title, before) {
    before?.();
    HS.go(view);
    const names = [title, ...window.HS_I18N.readings(title)];
    let tries = 0;
    const look = () => {
      const card = [...document.querySelectorAll('#view .card-head h2, #view .opt-boost-txt > b, #view .card .set-row .txt > b')].find((el) => names.some((n) => el.textContent.trim().startsWith(n)))?.closest('.opt-boost, .set-row, .card');
      if (card) return flash(card);
      if ((tries += 1) < 16 && HS.nav.current() === view) setTimeout(look, 120);
    };
    setTimeout(look, 60);
  }
  /** Scrolls something into the middle of the page and lights it up for a moment. */
  function flash(el) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.classList.remove('spotlit');
    void el.offsetWidth; // (the light starts again when the same thing is found twice)
    el.classList.add('spotlit');
    setTimeout(() => el.classList.remove('spotlit'), 2400);
  }

  function pages() {
    const order = HS.nav.order();
    const list = order.map((id, n) => ({ kind: 'page', id: `page:${id}`, icon: HS.views[id].icon, title: HS.views[id].title, words: PAGE_WORDS[id] ?? '', keys: n < 10 ? ['Ctrl', String((n + 1) % 10)] : null, run: () => HS.go(id) }));
    // the pages that are a tab of another place
    for (const id of ['mods', 'worlds', 'gallery', 'host']) list.push({ kind: 'page', id: `page:${id}`, icon: HS.views[id].icon, title: HS.views[id].title, words: PAGE_WORDS[id] ?? '', run: () => HS.go(id) });
    const inside = (id, parent, ic, title, words, run) => list.push({ kind: 'page', id: `page:${id}`, icon: ic, title, sub: HS.views[parent].title, words, run });
    inside('clips', 'gallery', 'video', 'Klipy', 'klip film montaz montuj tiktok shorts przytnij napisy muzyka zwolnione tempo edytor filmu', () => HS.openClips());
    inside('plus', 'shop', 'crown', 'Hammer+', 'hammer plus premium', () => HS.go('plus'));
    inside('season', 'shop', 'fire', 'Sezon', 'sezon battle pass poziomy nagrody zlota sciezka karnet', () => HS.go('season'));
    inside('shop-catalog', 'shop', 'store', 'Cały katalog', 'katalog wszystkie rzeczy polki sklep', () => HS.shopUi.openCatalog());
    inside('reforge', 'shop', 'hammer', 'Przekuwanie', 'przekuj kolor blask czasteczki napis kuznia wlasny kolor', () => HS.go('reforge'));
    inside('shop-packs', 'shop', 'coins', 'Hammer+ i młotki', 'kup mlotki paczki subskrypcja oferty', () => HS.shopUi.openPacks());
    inside('mods-installed', 'mods', 'check', 'Zainstalowane', 'zainstalowane mody aktualizuj wylacz usun', () => (HS.modsUi.open('installed'), HS.go('mods')));
    inside('mods-bundles', 'mods', 'layers', 'Zestawy', 'zestawy modow gotowe', () => (HS.modsUi.open('bundles'), HS.go('mods')));
    inside('skin-skins', 'skin', 'user', 'Skórki', 'skorka skin postac wyglad steve alex wgraj skorke', () => HS.skinUi.open('skins'));
    inside('skin-capes', 'skin', 'crown', 'Peleryny', 'peleryna cape', () => HS.skinUi.open('capes'));
    inside('skin-clothes', 'skin', 'shirt', 'Ubrania', 'koszulka bluza spodnie buty rekawiczki ubranie', () => HS.skinUi.open('extras', 'shirt'));
    inside('skin-extras', 'skin', 'feather', 'Dodatki', 'skrzydla czapka zwierzak okulary plecak kosmetyki', () => HS.skinUi.open('extras', 'wings'));
    inside('skin-glow', 'skin', 'sparkles', 'Poświata', 'aureola aura smuga', () => HS.skinUi.open('extras', 'halo'));
    inside('skin-items', 'skin', 'hammer', 'Przedmioty', 'miecz kilof luk skorki przedmiotow', () => HS.skinUi.open('items'));
    inside('skin-effects', 'skin', 'fire', 'Efekty', 'efekty zabojstwa trafienia slad miecza energia krag skoku rozpad polysk kill hit atak', () => HS.skinUi.open('effects'));
    inside('skin-outfits', 'skin', 'outfit', 'Zestawy', 'moje gotowe zestaw stroj outfit zapisz komplet demon serafin', () => HS.skinUi.open('outfits'));
    // (two places of „Efekty”, four of „Styl”)
    inside('skin-titles', 'skin', 'medal', 'Tytuły', 'tytul nad nickiem ranga title do zdobycia', () => HS.skinUi.open('effects', 'title'));
    inside('skin-entrances', 'skin', 'bolt', 'Wejścia', 'wejscie z efektem na serwer entrance piorun portal', () => HS.skinUi.open('effects', 'entrance'));
    inside('skin-walks', 'skin', 'walk', 'Chód', 'chod chodzenie bieganie styl walk ninja krol zombie luzak robot pingwin samolot', () => HS.skinUi.open('styles', 'walk'));
    inside('skin-poses', 'skin', 'person', 'Poza', 'poza pozy stanie postawa pose skrzyzowane rece salut', () => HS.skinUi.open('styles', 'pose'));
    inside('skin-sprays', 'skin', 'brush', 'Graffiti', 'graffiti spray malowanie na scianie styl', () => HS.skinUi.open('styles', 'spray'));
    inside('skin-emotes', 'skin', 'smile', 'Emotki', 'emotes taniec styl', () => HS.skinUi.open('styles', 'emote'));
    return list;
  }

  function instances() {
    return [...state.instances]
      .sort((a, b) => new Date(b.lastPlayed ?? 0) - new Date(a.lastPlayed ?? 0))
      .map((i) => {
        const run = state.running.get(i.id);
        return {
          kind: 'instance',
          id: `instance:${i.id}`,
          node: () => HS.tile(i, 30),
          title: i.name,
          raw: true,
          sub: `Minecraft ${i.mcVersion}${loaderOf(i)}`,
          words: `${i.mcVersion} ${i.loader}`,
          mark: run ? 'w grze' : i.id === state.instance?.id ? 'wybrana' : null,
          run: () => HS.instanceUi.open(i.id),
          alt: i.pending || run ? null : { label: 'Graj', run: () => HS.play(i.id) },
        };
      });
  }

  const actions = () => {
    const i = state.instance;
    const playing = i && state.running.has(i.id);
    const list = [];
    const add = (id, ic, title, words, run, sub = null) => list.push({ kind: 'action', id: `action:${id}`, icon: ic, title, sub, words, run });
    for (const id of state.running.keys()) {
      const inst = state.instances.find((x) => x.id === id);
      if (inst) list.push({ kind: 'action', id: `action:stop:${id}`, icon: 'stop', title: 'Zatrzymaj grę', sub: inst.name, subRaw: true, words: 'stop zamknij wylacz gre', now: true, run: () => HS.stop(id) });
    }
    if (i && !playing && !i.pending) add('play', 'play', 'Graj', 'start uruchom play', () => HS.play(i.id), i.name);
    add('optimize-all', 'magic', 'Zoptymalizuj wszystko', 'fps boost optymalizacja wiecej fps wydajnosc', optimizeAll);
    add('new-instance', 'plus', 'Nowa instancja', 'utworz dodaj instancje wersja', () => HS.editInstance());
    add('net-test', 'wifi', 'Test internetu', 'lag laguje lagi ping wifi wi-fi internet lacze router predkosc speedtest cofa packet loss', () => HS.netTestUi.open());
    add('fps-test', 'heartbeat', 'Test FPS', 'benchmark sprawdz fps', () => HS.openBenchmark(i?.id));
    add('code-shop', 'key', 'Wklej kod Hammer+ albo na młotki', 'mam kod hammer+ mlotki prezent giveaway', () => (HS.shopUi.openPacks(), afterPage('money', '.sm-mycode-card input')));
    add('code-item', 'gift', 'Wklej kod na przedmiot', 'mam kod peleryna skorka przedmiot giveaway', () => HS.skinUi.open('codes'));
    add('code-instance', 'paste', 'Wklej kod instancji', 'z kodu lub pliku import paczka znajomego', () => HS.shareUi.importDialog());
    add('invite', 'invite', 'Mam zaproszenie', 'wklej link zaproszenie serwer znajomy', () => HS.inviteUi.pasteDialog());
    add('import-launcher', 'import', 'Importuj z innego launchera', 'lunar client dawn feather badlion labymod curseforge prism multimc modrinth atlauncher gdlauncher przenies', () => HS.importerUi.open());
    add('updates', 'refresh', 'Sprawdź aktualizacje modów', 'aktualizuj mody update', () => HS.openUpdates(i?.id));
    if (i && i.loader !== 'vanilla') add('modscan', 'file-check', 'Skanuj mody', 'skaner modow wirus bezpieczenstwo podmieniony nieznany sprawdz mody antywirus zlosliwy', () => HS.modScanUi.open(i), i.name);
    if (i) {
      add('bring', 'arrow-right-in', 'Przenieś światy z innego klienta', 'lunar client dawn feather badlion labymod minecraft swiaty ustawienia serwery import', () => HS.bringUi.open(i), i.name);
      add('quick', 'sliders', 'Szybkie ustawienia gry', 'fov glosnosc czulosc klawisze opcje', () => HS.gameOptionsUi.open(i), i.name);
      add('lan', 'users', 'Graj ze znajomymi', 'otworz swiat dla znajomych lan', () => HS.lanUi.open(i), i.name);
      add('share', 'share', 'Udostępnij instancję', 'wyslij paczke kod eksport', () => HS.shareUi.exportDialog(i), i.name);
      add('folder', 'folder', 'Otwórz folder instancji', 'pliki katalog', () => HS.attempt(() => api.app.openFolder(i.id)), i.name);
    }
    const mine = HS.hostUi.active() ?? HS.hostUi.list()[0];
    if (!mine) add('host-new', 'tower', 'Stwórz własny serwer', 'postaw serwer hosting host paper pluginy', () => (HS.go('host'), afterPage('host', '[data-act=create]')));
    else if (mine.state === 'stopped') add('host-start', 'power', 'Uruchom serwer', 'wlacz moj serwer start hosting', () => (HS.hostUi.open(mine.id, 'overview'), HS.attempt(() => api.host.start(mine.id))), mine.name);
    else if (mine.state !== 'stopping') list.push({ kind: 'action', id: 'action:host-stop', icon: 'stop', title: 'Zatrzymaj serwer', sub: mine.name, subRaw: true, words: 'wylacz moj serwer stop hosting', now: true, run: () => HS.hostUi.stop(mine) });
    add('account', 'user-plus', 'Dodaj konto', 'zaloguj microsoft logowanie', () => HS.login());
    add('sound', 'volume', 'Wycisz albo włącz dźwięk', 'muzyka glosnik mute', () => document.getElementById('tb-sound')?.click());
    add('report', 'bullhorn', 'Zgłoś błąd', 'problem nie dziala pomoc', () => HS.reportUi.open());
    add('tour', 'compass', 'Pokaż samouczek', 'tutorial pomoc jak', () => HS.tourUi.replay());
    add('keys', 'keyboard', 'Skróty klawiszowe', 'klawisze skroty keyboard', () => shortcuts());
    for (const item of list) if (item.sub && !item.subRaw && [i?.name, mine?.name].includes(item.sub)) item.subRaw = true;
    return list;
  };
  /** „Zoptymalizuj wszystko”: the Optymalizacja page and its big button, pressed once it is there and free. */
  function optimizeAll() {
    HS.go('optimize');
    let tries = 0;
    const press = () => {
      const btn = document.querySelector('#view [data-install="all"]');
      if (btn && !btn.disabled) return btn.click();
      if ((tries += 1) < 25 && HS.nav.current() === 'optimize') setTimeout(press, 120);
    };
    setTimeout(press, 80);
  }
  /** After a page opened: the keyboard goes to one field of it (the code box of the Sklep). */
  function afterPage(view, selector) {
    let tries = 0;
    const look = () => {
      const el = document.querySelector(`#view ${selector.split(',').join(', #view ')}`);
      if (el) return (el.scrollIntoView({ block: 'center', behavior: 'instant' }), el.focus({ preventScroll: true }));
      if ((tries += 1) < 25 && HS.nav.current() === view) setTimeout(look, 120);
    };
    setTimeout(look, 80);
  }

  /** Single settings: Ustawienia's own rows, and the cards of Optymalizacja. */
  function settings() {
    const list = HS.settingsUi.index().map((s) => ({ kind: 'setting', id: `setting:${s.cat}:${s.title}`, icon: s.icon, title: s.title, sub: s.catTitle, words: s.words ?? '', run: () => HS.settingsUi.reveal(s.title, s.cat) }));
    // (`section`: the page shows one section at a time – the card's own is opened first)
    const fps = (title, ic, words, section) => list.push({ kind: 'setting', id: `setting:optimize:${title}`, icon: ic, title, sub: HS.views.optimize.title, words, run: () => showCard('optimize', title, section ? () => HS.optimizeUi.open(section) : null) });
    fps('Słaby komp / laptop', 'laptop', 'slaby komputer laptop max fps najwiecej fps tryb');
    fps('Potato graphics', 'image', 'potato ziemniak tekstury piksele fps');
    fps('Dostrój do mojego komputera', 'gauge', 'dostroj dostrajanie automatycznie sprawdz klatki fps ustawienia');
    fps('Pamięć RAM', 'memory', 'ram pamiec gry', 'java');
    fps('Flagi Javy', 'java', 'java g1gc zgc flagi', 'java');
    fps('Ustawienia grafiki', 'palette', 'grafika presety slaby komputer maks fps jakosc', 'gfx');
    fps('Strażnik FPS', 'shield', 'straznik fps pilnuje klatek mgla 60', 'gfx');
    fps('Silnik grafiki', 'cpu', 'vulkan opengl api sterownik render', 'gfx');
    fps('Mody wydajnościowe', 'bolt', 'sodium lithium mody fps', 'mods');
    fps('Shadery dopasowane do komputera', 'sun', 'shadery iris', 'gfx');
    fps('System', 'cpu', 'priorytet karta graficzna plan zasilania', 'system');
    return list;
  }

  /* ── the servers of the selected instance and the friends: asked once per opening ── */
  let servers = [];
  let friends = [];
  async function loadLists(redraw) {
    const i = state.instance;
    servers = [];
    friends = HS.friendsUi.known();
    if (i && !i.pending) {
      api.servers
        .list(i.id)
        .then((list) => {
          servers = (Array.isArray(list) ? list : (list?.servers ?? [])).map((s) => ({
            kind: 'server',
            id: `server:${s.address}`,
            icon: 'server',
            title: s.name || s.address,
            raw: true,
            sub: s.address,
            subRaw: true,
            words: s.address,
            run: () => HS.go('servers'),
            alt: state.running.has(i.id) ? null : { label: 'Graj', run: () => HS.play(i.id, { server: s.address }) },
          }));
          redraw();
        })
        .catch(() => {});
    }
    if (!friends.length) {
      // (the list comes with the launcher's own „I am here” – asked only when the player has friends switched on)
      friends = await HS.friendsUi.refresh();
      redraw();
    }
  }
  const friendItems = () =>
    friends.map((f) => ({
      kind: 'friend',
      id: `friend:${f.mc}`,
      node: () => HS.head({ name: f.name }, 30),
      title: f.name || '?',
      raw: true,
      sub: HS.friendsUi.statusLine(f),
      words: f.server ?? '',
      mark: f.status === 'playing' ? 'w grze' : null,
      run: () => (f.status === 'playing' ? HS.friendsUi.joinGame(f) : HS.go('friends')),
    }));

  /* ── the window ── */
  let overlay = null;
  let opener = null;

  function open(start = '') {
    if (overlay) return;
    const root = document.getElementById('modal-root');
    opener = document.activeElement;
    let filter = 'all';
    let shown = []; // the rows on the list, top to bottom
    let at = 0; // the one the keyboard is on

    const input = h('input.pal-input', { type: 'text', placeholder: 'Szukaj stron, instancji, ustawień i akcji…', spellcheck: false, autocomplete: 'off', maxLength: 80, 'aria-label': 'Szukaj w launcherze', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-list', value: start });
    const chips = h('div.pal-filters', { role: 'tablist', 'aria-label': 'Czego szukasz' });
    const list = h('div.pal-list.scroll', { id: 'pal-list', role: 'listbox', 'aria-label': 'Wyniki' });
    const hintAlt = h('span.pal-hint.alt', h('span.kbd', 'Ctrl'), h('span.kbd', 'Enter'), h('span', 'graj'));
    const foot = h(
      'div.pal-foot',
      h('span.pal-hint', h('span.kbd', '↑'), h('span.kbd', '↓'), h('span', 'wybierz')),
      h('span.pal-hint', h('span.kbd', 'Enter'), h('span', 'otwórz')),
      hintAlt,
      h('span.pal-hint', h('span.kbd', 'Tab'), h('span', 'filtr')),
      h('span.pal-hint', h('span.kbd', 'Esc'), h('span', 'zamknij')),
      h('button.pal-keys-link', { type: 'button', onclick: () => (close(), shortcuts()) }, icon('keyboard'), 'Wszystkie skróty'),
    );
    const box = h('div.palette', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Szukaj w launcherze' }, h('div.pal-head', icon('search'), input, h('span.kbd.pal-esc', 'Esc')), chips, list, foot);
    overlay = h('div.overlay.pal-overlay', { onmousedown: (e) => e.target === overlay && close() }, box);

    const all = () => [...actions().filter((a) => a.now), ...pages(), ...instances(), ...servers, ...friendItems(), ...settings(), ...actions().filter((a) => !a.now)];

    /** How well a row answers the words typed: its name first, then the hidden words and the line under the name. */
    const scoreOf = (item, q) => {
      const title = HS.fuzzy(q, item.title);
      const english = item.raw ? 0 : HS.fuzzy(q, HS.t(item.title));
      const sub = item.sub ? HS.fuzzy(q, item.subRaw ? item.sub : `${item.sub} ${HS.t(item.sub)}`) * 0.5 : 0;
      const words = item.words ? HS.fuzzy(q, item.words) * 0.6 : 0;
      // (two things named alike: a page before an action before a setting)
      const bonus = { page: 6, instance: 5, action: 4, friend: 3, server: 3, setting: 0 }[item.kind];
      const best = Math.max(title, english, sub, words);
      return best ? best + bonus : 0;
    };

    const rowOf = (item, n) => {
      const el = h(
        `button.pal-row${n === at ? '.on' : ''}`,
        { type: 'button', role: 'option', id: `pal-row-${n}`, 'aria-selected': String(n === at), dataset: { id: item.id }, onclick: () => run(item), onmousemove: () => n !== at && move(n, false) },
        h('span.pal-ico', item.node ? item.node() : icon(item.icon)),
        h('span.pal-txt', item.raw ? HS.raw(h('b.ellipsis', item.title)) : h('b.ellipsis', item.title), item.sub ? (item.subRaw ? HS.raw(h('small.ellipsis', item.sub)) : h('small.ellipsis', item.sub)) : null),
        item.mark ? h(`span.pal-mark${item.mark === 'w grze' ? '.live' : ''}`, item.mark) : null,
        item.keys ? h('span.pal-keys', item.keys.map((k) => h('span.kbd', k))) : null,
        item.alt ? h('span.pal-alt', { role: 'button', tabindex: '-1', title: 'Ctrl+Enter', onclick: (e) => (e.stopPropagation(), run(item, true)) }, icon('play'), h('span', item.alt.label)) : null,
        h('span.pal-kind', KINDS[item.kind]),
      );
      return el;
    };

    function draw() {
      const q = input.value.trim();
      const pool = all().filter((it) => filter === 'all' || it.kind === filter);
      const out = [];
      if (q) {
        shown = pool
          .map((item) => ({ item, score: scoreOf(item, q) }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 40)
          .map((x) => x.item);
        shown.forEach((item, n) => out.push(rowOf(item, n)));
      } else if (filter === 'all') {
        // nothing typed yet: what is going on now, the instances played last, every page, the handiest actions
        const groups = [
          ['Teraz', pool.filter((it) => it.now)],
          ['Ostatnio grane', pool.filter((it) => it.kind === 'instance').slice(0, 4)],
          ['Strony', pool.filter((it) => it.kind === 'page' && it.keys)],
          ['Akcje', pool.filter((it) => it.kind === 'action' && !it.now).slice(0, 9)],
        ].filter(([, items]) => items.length);
        shown = groups.flatMap(([, items]) => items);
        let n = 0;
        for (const [label, items] of groups) out.push(h('div.pal-group', { role: 'presentation' }, label), ...items.map((item) => rowOf(item, n++)));
      } else {
        shown = pool;
        shown.forEach((item, n) => out.push(rowOf(item, n)));
      }
      at = Math.min(at, Math.max(0, shown.length - 1));
      if (!shown.length) {
        const empty =
          filter === 'server' && !q
            ? ['server', 'Brak serwerów', 'Wybrana instancja nie ma jeszcze serwerów na liście. Dodasz je na stronie Serwery.']
            : filter === 'friend' && !q
              ? ['users', 'Brak znajomych', 'Znajomych dodasz na stronie Znajomi – po nicku z Minecrafta.']
              : ['search', 'Nic nie znaleziono', 'Spróbuj innego słowa – albo wybierz „Wszystko”.'];
        out.push(h('div.pal-empty', HS.empty(...empty)));
      }
      clear(list, out);
      list.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', shown.length ? `pal-row-${at}` : '');
      hintAlt.hidden = !shown[at]?.alt;
      clear(
        chips,
        FILTERS.map(([id, label, ic]) => h(`button.pal-filter${filter === id ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(filter === id), tabindex: '-1', dataset: { filter: id }, onclick: () => (setFilter(id), input.focus()) }, icon(ic), label)),
      );
    }
    function move(to, scroll = true) {
      if (!shown.length) return;
      at = (to + shown.length) % shown.length;
      list.querySelectorAll('.pal-row').forEach((el, n) => {
        el.classList.toggle('on', n === at);
        el.setAttribute('aria-selected', String(n === at));
      });
      if (scroll) list.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', `pal-row-${at}`);
      hintAlt.hidden = !shown[at]?.alt;
    }
    function setFilter(id) {
      filter = id;
      at = 0;
      draw();
    }
    function run(item, alt = false) {
      if (!item) return;
      const what = alt && item.alt ? item.alt.run : item.run;
      close({ back: false });
      what();
    }
    const onKey = (e) => {
      if (overlay !== root.lastElementChild) return; // (something opened on top – it answers)
      if (e.key === 'Escape') {
        e.preventDefault();
        if (input.value) ((input.value = ''), (at = 0), draw());
        else close();
      } else if (e.key === 'ArrowDown') (e.preventDefault(), move(at + 1));
      else if (e.key === 'ArrowUp') (e.preventDefault(), move(at - 1));
      else if (e.key === 'PageDown') (e.preventDefault(), move(Math.min(shown.length - 1, at + 6)));
      else if (e.key === 'PageUp') (e.preventDefault(), move(Math.max(0, at - 6)));
      else if (e.key === 'Home' && !input.value) (e.preventDefault(), move(0));
      else if (e.key === 'End' && !input.value) (e.preventDefault(), move(shown.length - 1));
      else if (e.key === 'Enter') (e.preventDefault(), run(shown[at], e.ctrlKey || e.metaKey));
      else if (e.key === 'Tab') {
        e.preventDefault();
        const n = FILTERS.findIndex(([id]) => id === filter);
        setFilter(FILTERS[(n + (e.shiftKey ? -1 : 1) + FILTERS.length) % FILTERS.length][0]);
        input.focus();
      }
    };
    input.addEventListener('input', () => ((at = 0), draw()));
    box.addEventListener('keydown', onKey);
    overlay.stop = () => offs.forEach((f) => f());
    // a game started or ended, an instance came or went while the window is open
    const offs = [bus.calm('game', draw), bus.calm('instances', draw)];

    root.append(overlay);
    draw();
    loadLists(() => overlay && box.isConnected && draw());
    input.focus();
    input.select();
  }

  function close({ back = true } = {}) {
    if (!overlay) return;
    overlay.stop?.();
    overlay.remove();
    overlay = null;
    if (back && opener?.isConnected && opener !== document.body) opener.focus?.({ preventScroll: true });
    opener = null;
  }

  /* ── the sheet with every keyboard shortcut ── */
  let sheet = null; // the open sheet (one at a time – „?” pressed again changes nothing)
  function shortcuts() {
    if (sheet?.box.isConnected) return;
    const key = (...keys) => h('span.keys', keys.map((k, n) => [n ? h('i', '+') : null, h('span.kbd', k)]));
    const line = (keys, text) => h('div.key-row', keys, h('span', text));
    const group = (ic, title, rows, note = null) => h('section.key-group', h('h3', icon(ic), title), rows, note ? h('p.hint', note) : null);
    const order = HS.nav.order();
    sheet = HS.modal({
      title: 'Skróty klawiszowe',
      icon: 'keyboard',
      wide: true,
      body: h(
        'div.key-sheet',
        group('bolt', 'Wszędzie w launcherze', [
          line(key('Ctrl', 'K'), 'Szukaj: strony, instancje, ustawienia i akcje'),
          line(key('Ctrl', ','), 'Ustawienia'),
          line(key('Ctrl', 'N'), 'Nowa instancja'),
          line(key('Alt', '←'), 'Wróć do poprzedniej strony'),
          line(key('?'), 'Ta ściąga ze skrótami'),
          line(key('Esc'), 'Zamknij okno albo menu'),
        ]),
        group(
          'compass',
          'Strony z menu',
          h(
            'div.key-pages',
            order.slice(0, 10).map((id, n) => line(key('Ctrl', String((n + 1) % 10)), HS.views[id].title)),
          ),
        ),
        group('search', 'W wyszukiwarce', [
          line(h('span.keys', h('span.kbd', '↑'), h('span.kbd', '↓')), 'Wybierz wynik'),
          line(key('Enter'), 'Otwórz albo zrób to, co wybrane'),
          line(key('Ctrl', 'Enter'), 'Graj od razu – na instancji albo serwerze'),
          line(key('Tab'), 'Następny filtr: strony, instancje, ustawienia…'),
        ]),
        group(
          'gamepad',
          'W grze z Hammer Client',
          [line(key('Prawy Shift'), 'Panel modów Hammer Client'), line(key('H'), 'Koło emotek'), line(key('Z'), 'Reakcje'), line(key('M'), 'Mapa świata'), line(key('F6'), 'Tryb foto'), line(key('J'), 'Podsumowanie sesji'), line(key('K'), 'Lista zadań'), line(key('F2'), 'Zrzut ekranu – trafia do Galerii')],
          'To domyślne klawisze. Zmienisz je w grze: Hammer Mody → Ustawienia → Klawisze.',
        ),
      ),
      foot: h('button.btn.primary', { type: 'button', onclick: () => sheet.close() }, 'Gotowe'),
    });
  }

  HS.paletteUi = { open, close, isOpen: () => Boolean(overlay), shortcuts, showCard, flash };
})();
