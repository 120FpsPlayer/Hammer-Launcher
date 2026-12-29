'use strict';
/* Mój serwer – a real Minecraft server on the player's own computer (src/main/host.js): the welcome of a player who has
   none yet, the window that makes one, and the page of a server – START / STOP on top and tabs: Przegląd (the address for
   friends through the player's own free playit.gg account – src/main/playit.js, who is on it), Konsola, Gracze,
   Pluginy / Mody, Świat and Ustawienia. The state comes from the launcher as 'host:state' and 'host:tunnel'. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  const EULA = 'https://aka.ms/MinecraftEULA';
  const KINDS = {
    paper: { name: 'Z pluginami', maker: 'Paper', icon: 'puzzle', text: 'Komendy /home i /tpa, ochrona działek i setki innych dodatków. Znajomi wchodzą zwykłym Minecraftem.', tab: 'Pluginy' },
    fabric: { name: 'Z modami', maker: 'Fabric', icon: 'cubes', text: 'Nowe bloki, moby i maszyny. Znajomi potrzebują tych samych modów.', tab: 'Mody' },
    vanilla: { name: 'Czysty Minecraft', maker: 'Mojang', icon: 'cube', text: 'Dokładnie taka gra, jaką znasz – bez dodatków.', tab: null },
  };
  const STATES = { stopped: 'Wyłączony', preparing: 'Przygotowuję…', starting: 'Uruchamia się…', running: 'Działa', stopping: 'Zapisuję świat i zamykam…' };
  const MODES = [
    { value: 'survival', label: 'Przetrwanie' },
    { value: 'creative', label: 'Kreatywny' },
    { value: 'adventure', label: 'Przygoda' },
  ];
  const LEVELS = [
    { value: 'peaceful', label: 'Pokojowy' },
    { value: 'easy', label: 'Łatwy' },
    { value: 'normal', label: 'Normalny' },
    { value: 'hard', label: 'Trudny' },
  ];
  const RULES = {
    keepInventory: ['Zachowaj ekwipunek po śmierci', 'Gracz nie gubi przedmiotów i doświadczenia, gdy zginie.'],
    pvp: ['Walka między graczami (PvP)', 'Wyłączone: gracze nie mogą się nawzajem ranić.'],
    mobGriefing: ['Moby niszczą bloki', 'Wyłączone: creepery nie robią dziur, endermany nie kradną bloków.'],
    daylight: ['Dzień i noc się zmieniają', 'Wyłączone: czas stoi w miejscu.'],
    weather: ['Pogoda się zmienia', 'Wyłączone: zostaje taka, jaka jest teraz.'],
  };
  /** Plugins and mods most servers want – by their Modrinth address; only the ones made for the server's version are offered. */
  const PICKS = {
    paper: [
      ['essentialsx', 'EssentialsX', 'Komendy /home, /tpa, /spawn i wiele innych.'],
      ['griefprevention', 'GriefPrevention', 'Każdy zaznacza swoją działkę i nikt jej nie zniszczy.'],
      ['viaversion', 'ViaVersion', 'Wpuszcza graczy z nowszą wersją Minecrafta.'],
      ['viabackwards', 'ViaBackwards', 'Wpuszcza też graczy ze starszą wersją (razem z ViaVersion).'],
      ['luckperms', 'LuckPerms', 'Rangi i uprawnienia – np. budowniczy albo moderator.'],
      ['veinminer', 'VeinMiner', 'Cała żyła rudy albo drzewo za jednym razem.'],
      ['worldedit', 'WorldEdit', 'Szybkie budowanie i zmienianie terenu.'],
      ['simple-voice-chat', 'Simple Voice Chat', 'Rozmowy głosowe w grze – gracze też potrzebują tego moda.'],
    ],
    fabric: [
      ['fabric-api', 'Fabric API', 'Potrzebuje go większość modów.'],
      ['lithium', 'Lithium', 'Serwer działa szybciej – nic w grze się nie zmienia.'],
      ['ferrite-core', 'FerriteCore', 'Serwer zajmuje mniej pamięci.'],
      ['krypton', 'Krypton', 'Lżejsze połączenie dla graczy.'],
      ['chunky', 'Chunky', 'Przygotowuje teren z góry, żeby potem nie przycinało.'],
    ],
  };
  const QUICK = [
    ['Dzień', 'time set day', 'sun'],
    ['Noc', 'time set night', 'star'],
    ['Ładna pogoda', 'weather clear', 'cloud-sun'],
    ['Zapisz świat', 'save-all', 'save'],
  ];

  /* ── what the launcher knows, for every place that shows it ── */
  let servers = null; // null until asked for the first time
  let tunnel = { supported: false, linked: false, claim: null, phase: 'off', address: null };
  let zone = null; // 'hammerclient.com' – servers get a name of their own there (src/main/hostdomain.js); null: only playit.gg's
  let extra = { defaults: { memoryMb: 4096, maxMemory: 8192, totalMb: 16384 }, owner: null };
  const get = (id) => (servers ?? []).find((s) => s.id === id) ?? null;
  const active = () => (servers ?? []).find((s) => s.state !== 'stopped') ?? null;
  /** The server the page shows: the one picked last, else the one that runs. */
  const onPage = () => get(HS.remember('host.id')) ?? active() ?? servers?.[0] ?? null;
  async function load() {
    const info = await api.host.info();
    servers = info.servers;
    tunnel = info.tunnel;
    extra = { defaults: info.defaults, owner: info.owner };
    bus.emit('host');
    api.host.site().then((site) => {
      if ((site?.domain ?? null) === zone) return;
      zone = site?.domain ?? null;
      bus.emit('host');
    }, () => null);
    return servers;
  }
  api.on('host:state', (s) => {
    const list = servers ?? [];
    const at = list.findIndex((x) => x.id === s.id);
    const was = list[at];
    servers = at === -1 ? [s, ...list] : list.map((x, i) => (i === at ? s : x));
    if (was && was.state !== 'running' && s.state === 'running') HS.toast('ok', `Serwer „${s.name}” działa – można wchodzić!`, 6000);
    if (was && was.state !== 'stopped' && s.state === 'stopped' && s.error) HS.toast('err', s.error, 9000);
    bus.emit('host', s);
  });
  api.on('host:removed', ({ id }) => {
    servers = (servers ?? []).filter((s) => s.id !== id);
    bus.emit('host');
  });
  api.on('host:tunnel', (t) => {
    const was = tunnel;
    tunnel = t;
    if (!was.linked && t.linked) HS.toast('ok', 'Połączono z playit.gg – Twój serwer dostanie adres dla znajomych.', 7000);
    bus.emit('host');
  });
  api.on('host:open', () => HS.go('host'));

  /* ── small pieces ── */
  const steps = (...items) => h('ol.lan-steps', items.map((x, i) => h('li', h('span.n', String(i + 1)), h('span', x))));
  const gameLine = (s) => `Minecraft ${s.mcVersion} · ${s.kindName}`;
  const copy = (text, done) => HS.copyText(text, done);
  /** Why nobody is on it: it is off – or on its way (a server that starts must not read „wyłączony”). */
  const offLine = (s) => (s.state === 'stopped' ? 'Serwer jest wyłączony.' : s.state === 'stopping' ? 'Serwer się zamyka.' : 'Serwer jeszcze się uruchamia.');
  const stateDot = (s) => h(`i.host-dot.${s.state}`, { 'aria-hidden': 'true' });
  const card = (ic, title, ...rest) => h('section.card', h('div.card-head', icon(ic), h('h2.grow', title)), ...rest);
  const setRow = (title, text, ...ctl) => h('div.set-row', h('div.txt', h('b', title), text ? h('small', text) : null), h('div.ctl', ...ctl));

  /** The address friends get: the server's own name once it works, else the one from playit.gg. */
  const addressOf = (s) => (tunnel.address && s.domain?.ready ? s.domain.address : tunnel.address);
  const nameIn = (text) => window.HS_DOMAIN.clean(text);
  /** „ekipa” with „.hammerclient.com” behind it – the field in which the player types the name. */
  function nameField(value, oninput) {
    const input = h('input.input.code', { value, maxLength: 40, spellcheck: false, autocomplete: 'off', 'aria-label': 'Adres serwera' });
    input.addEventListener('input', () => oninput?.());
    return { input, box: h('div.host-domain', input, HS.raw(h('span', `.${zone}`))) };
  }
  const CHANGED = 'Adres zmieniony – zadziała za kilkanaście sekund.';
  /** Another name for a server: what is typed is shown as the address it becomes. */
  function domainDialog(s, wish = null) {
    const said = h('p.hint');
    const go = h('button.btn.primary', { type: 'button' }, icon('check'), 'Ustaw adres');
    const draw = () => {
      const name = nameIn(field.input.value);
      const ok = name.length >= window.HS_DOMAIN.MIN;
      go.disabled = !ok || (name === s.domain?.name && s.domain.ready);
      clear(said, ok ? ['Znajomi wpiszą: ', HS.raw(h('b', `${name}.${zone}`))] : 'Co najmniej 3 znaki: litery, cyfry i myślniki.');
    };
    const field = nameField(wish ?? s.domain?.name ?? nameIn(s.name), draw);
    const m = HS.modal({
      title: 'Adres serwera',
      icon: 'globe',
      body: h('div.form', h('div.field', h('span', 'Własny adres'), field.box, said), s.domain?.ready ? h('p.hint', 'Stary adres przestanie działać – wyślij znajomym nowy.') : null),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go],
    });
    const send = () =>
      go.disabled ||
      HS.busy(go, async () => {
        const res = await attempt(() => api.host.domain(s.id, field.input.value));
        if (!res) return;
        m.close();
        HS.toast('ok', res.domain?.address ? CHANGED : 'Zapisane – serwer dostanie ten adres przy pierwszym uruchomieniu.');
      });
    go.onclick = send;
    field.input.addEventListener('keydown', (e) => e.key === 'Enter' && send());
    draw();
  }

  const start = (s, opts) => attempt(() => api.host.start(s.id, opts));
  async function stop(s) {
    if (s.players.length && !(await HS.confirmDialog({ title: 'Zatrzymać serwer?', text: `Na serwerze: ${s.players.map((p) => p.name).slice(0, 5).join(', ')}${s.players.length > 5 ? '…' : ''}. Gracze zostaną rozłączeni, a świat zapisze się sam.`, confirm: 'Zatrzymaj serwer' }))) return;
    attempt(() => api.host.stop(s.id));
  }

  /** „Wejdź na serwer”: straight into the game with an instance of the same version – a new one when there is none. */
  async function join(s, btn) {
    if (!state.account) return HS.login();
    return HS.busy(btn, async () => {
      const info = await attempt(() => api.host.join(s.id));
      if (!info) return;
      const free = info.fits.find((f) => !state.running.has(f.id));
      if (!free && info.fits.length) return HS.toast('info', 'Gra w tej wersji już działa – wejdź na serwer w grze: Tryb wieloosobowy → Twój serwer.', 7000);
      if (!free && !(await HS.confirmDialog({ title: 'Przygotować grę?', text: `Nie masz jeszcze instancji z Minecraftem ${s.mcVersion}. Launcher zrobi ją teraz i od razu wejdzie na Twój serwer.`, confirm: 'Utwórz i graj' }))) return;
      const res = await attempt(() => api.invite.accept(info.token, { instanceId: free?.id ?? null }));
      if (!res) return;
      await state.refreshInstances().catch(() => null);
      HS.play(res.instance.id, { server: res.server });
    });
  }

  /* ── no server yet ── */
  function welcome() {
    const point = (ic, title, text) => h('div.host-point', h('span.hub-link-ico', icon(ic)), h('div', h('b', title), h('small', text)));
    return h(
      'section.card.host-hero',
      h('div.host-aura', { 'aria-hidden': 'true' }),
      h('span.host-emblem', { 'aria-hidden': 'true' }, icon('tower')),
      h('h2', 'Postaw własny serwer Minecraft'),
      h('p', 'Za darmo, w dwie minuty i bez grzebania w routerze. Wybierasz wersję, klikasz i wysyłasz znajomym adres.'),
      h('button.btn.primary.big', { type: 'button', dataset: { act: 'create' }, onclick: () => createDialog() }, icon('plus'), 'Stwórz serwer'),
      h(
        'div.host-points',
        point('users', 'Adres dla znajomych', 'Wchodzą z dowolnego miejsca – adres daje darmowe konto playit.gg.'),
        point('puzzle', 'Pluginy i mody', 'Dodajesz je jednym kliknięciem, tak jak do gry.'),
        point('shield', 'Ty decydujesz, kto wchodzi', 'Obcych serwer nie wpuści, dopóki nie klikniesz „Wpuść”.'),
        point('archive', 'Kopie świata', 'Launcher robi je sam raz dziennie, przed uruchomieniem.'),
      ),
      h('p.hint', 'Serwer działa na Twoim komputerze, więc jest dostępny wtedy, gdy komputer i launcher są włączone.'),
    );
  }

  /* ── making one ── */
  const lists = new Map(); // kind → its game versions
  async function versionsOf(kind) {
    if (!lists.has(kind)) lists.set(kind, await api.host.versions(kind));
    return lists.get(kind);
  }

  function createDialog() {
    const i = state.instance;
    const pick = { kind: 'paper', mcVersion: null, memoryMb: extra.defaults.memoryMb, white: true, premium: true, source: '', world: 'new', mods: false };
    const name = h('input.input', { maxLength: 32, value: !extra.owner ? HS.t('Mój serwer') : window.HS_I18N.lang === 'en' ? `${extra.owner.name}'s server` : `Serwer ${extra.owner.name}`, placeholder: 'np. Survival z ekipą' });
    const kinds = h('div.host-kinds', { role: 'radiogroup', 'aria-label': 'Rodzaj serwera' });
    const versionBox = h('div');
    const versionNote = h('div.hint');
    const modsBox = h('div');
    const worldBox = h('div');
    const seed = h('input.input', { maxLength: 64, placeholder: 'puste = losowy świat', spellcheck: false });
    const memVal = h('b.host-mem');
    const mem = HS.range(h('input', { type: 'range', min: 1024, max: extra.defaults.maxMemory, step: 256, value: pick.memoryMb, 'aria-label': 'Pamięć dla serwera' }));
    const drawMem = () => (memVal.textContent = fmt.mb(Number(mem.value)));
    mem.addEventListener('input', () => ((pick.memoryMb = Number(mem.value)), drawMem()));
    const eula = h('input', { type: 'checkbox', onchange: () => drawGo() });
    const go = h('button.btn.primary', { type: 'button', disabled: true }, icon('play'), 'Utwórz i uruchom');
    const cancel = h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj');
    const drawGo = () => (go.disabled = !(eula.checked && pick.mcVersion && name.value.trim()));
    const nice = h('div.hint'); // the address the name gives – while typing
    const drawNice = () => {
      const word = nameIn(name.value);
      clear(nice, zone && word.length >= window.HS_DOMAIN.MIN ? ['Adres dla znajomych: ', HS.raw(h('b.host-nice', `${word}.${zone}`)), h('span', ' – gdy będzie wolny')] : null);
    };
    name.addEventListener('input', () => (drawGo(), drawNice()));

    function drawKinds() {
      clear(
        kinds,
        Object.entries(KINDS).map(([id, k]) =>
          h(
            `button.host-kind${pick.kind === id ? '.on' : ''}`,
            { type: 'button', role: 'radio', 'aria-checked': String(pick.kind === id), dataset: { kind: id }, onclick: () => ((pick.kind = id), drawKinds(), drawVersions(), drawMods()) },
            h('span.host-kind-ico', icon(k.icon)),
            h('b', k.name),
            h('small', k.text),
            h('span.chip', k.maker),
          ),
        ),
      );
    }
    let asked = 0;
    async function drawVersions() {
      const mine = ++asked;
      pick.mcVersion = null;
      drawGo();
      clear(versionBox, h('div.skeleton', { style: { height: '40px' } }));
      versionNote.textContent = '';
      let list;
      try {
        list = await versionsOf(pick.kind);
      } catch (err) {
        if (mine !== asked) return;
        clear(versionBox, h('button.btn', { type: 'button', onclick: () => drawVersions() }, icon('refresh'), 'Spróbuj ponownie'));
        versionNote.textContent = err?.message ?? String(err);
        return;
      }
      if (mine !== asked || !m.box.isConnected) return;
      // the version the player plays now, when this kind has it – friends and the player can come in at once
      const first = list.includes(i?.mcVersion) ? i.mcVersion : list[0];
      pick.mcVersion = first;
      const from = (state.instances ?? []).filter((x) => x.mcVersion === first).length;
      clear(versionBox, HS.select(list.map((v) => ({ value: v, label: v })), first, (v) => ((pick.mcVersion = v), drawMods(), drawGo())));
      versionNote.textContent = from && first === i?.mcVersion ? 'Ta sama, w której teraz grasz.' : 'Znajomi muszą grać w tej samej wersji.';
      drawMods();
      drawGo();
    }
    function drawMods() {
      const fit = (state.instances ?? []).filter((x) => x.loader === 'fabric' && x.mcVersion === pick.mcVersion && !x.pending);
      if (pick.kind !== 'fabric' || !fit.length) {
        pick.source = '';
        return clear(modsBox);
      }
      if (!fit.some((x) => x.id === pick.source)) pick.source = '';
      return clear(modsBox, HS.field('Mody', HS.raw(HS.select([{ value: '', label: HS.t('Bez modów – dodam później') }, ...fit.map((x) => ({ value: x.id, label: x.name }))], pick.source, (v) => (pick.source = v))), 'Możesz wziąć mody z jednej ze swoich instancji. Te, które działają tylko w grze (np. minimapa), launcher pominie.'));
    }
    let worlds = null;
    async function drawWorld() {
      const chosen = h('div.host-world');
      clear(worldBox, HS.seg([{ value: 'new', label: 'Nowy świat', icon: 'seedling' }, { value: 'own', label: 'Mój świat z gry', icon: 'globe' }], pick.world, (v) => ((pick.world = v), drawWorld())), chosen);
      if (pick.world === 'new') {
        pick.from = null;
        return clear(chosen, HS.field('Ziarno świata (seed)', seed));
      }
      clear(chosen, h('div.skeleton', { style: { height: '40px' } }));
      worlds ??= await worldChoices();
      if (!chosen.isConnected) return undefined;
      if (!worlds.length) return clear(chosen, h('p.hint', 'Nie masz jeszcze żadnego świata w grze jednoosobowej.'));
      pick.from ??= worlds[0].value;
      return clear(chosen, HS.raw(HS.select(worlds, pick.from, (v) => (pick.from = v))), h('div.hint', 'Serwer dostanie kopię – Twój świat w grze zostaje, jaki jest.'));
    }

    const m = HS.modal({
      title: 'Nowy serwer',
      icon: 'tower',
      wide: true,
      body: h(
        'div.form.host-form',
        kinds,
        h('div.host-two', h('label.field', h('span', 'Nazwa serwera'), name, nice), h('div.field', h('span', 'Wersja Minecrafta'), versionBox, versionNote)),
        modsBox,
        h('div.field', h('span', 'Świat'), worldBox),
        h(
          'div.host-two',
          h('div.field', h('span', 'Pamięć dla serwera'), h('div.host-mem-row', mem, memVal), h('div.hint', 'Reszta zostaje dla gry i systemu.')),
          h('div.field', h('span', 'Kto może wejść'), HS.seg([{ value: true, label: 'Kogo wpuszczę', icon: 'user-check' }, { value: false, label: 'Każdy z adresem', icon: 'users' }], pick.white, (v) => (pick.white = v)), h('div.hint', 'Gdy ktoś nowy zapuka, launcher zapyta, czy go wpuścić.')),
        ),
      ),
      // the consent stands beside the button it unlocks, in a small window too
      foot: [h('label.check.host-eula', { title: 'Wymaga tego Mojang od każdego, kto stawia serwer.' }, eula, h('span', 'Zgadzam się na ', h('a', { href: '#', onclick: (e) => (e.preventDefault(), HS.open(EULA)) }, 'regulamin Minecrafta (EULA)'))), cancel, go],
    });
    go.onclick = () =>
      HS.busy(go, async () => {
        const own = pick.world === 'own' && pick.from ? pick.from.split('\n') : null;
        const made = await attempt(() =>
          api.host.create({ name: name.value, kind: pick.kind, mcVersion: pick.mcVersion, memoryMb: pick.memoryMb, eula: eula.checked, seed: pick.world === 'new' ? seed.value : '', fields: { 'white-list': pick.white }, world: own ? { instanceId: own[0], folder: own[1] } : null, instanceId: pick.source || null }),
        );
        if (!made) return;
        HS.remember('host.id', made.id);
        HS.remember('host.tab', 'overview');
        m.close();
        await load();
        HS.go('host');
        start(made);
      });
    drawKinds();
    drawVersions();
    drawWorld();
    drawMem();
    drawNice();
    setTimeout(() => name.select(), 30);
  }

  /** The player's singleplayer worlds, for a list: value „instance id\nfolder”. */
  async function worldChoices() {
    const out = [];
    for (const i of (state.instances ?? []).filter((x) => !x.pending)) {
      const list = await api.worlds.list(i.id).catch(() => []);
      for (const w of list) if (!w.broken) out.push({ value: `${i.id}\n${w.folder}`, label: `${w.name} – ${i.name}${w.version ? ` (${w.version})` : ''}` });
    }
    return out;
  }

  /* ── the address for friends ── */
  function addressCard(s) {
    const t = tunnel;
    const live = s.state === 'running' || s.state === 'starting';
    const on = t.phase === 'online' && live;
    const address = addressOf(s);
    const own = Boolean(address) && address !== t.address;
    const link = (el) => HS.busy(el, () => attempt(() => api.host.tunnel('link')));
    // playit's own words under the note: for whoever helps the player from a screenshot
    const detail = t.detail ? HS.raw(h('p.hint.host-detail', t.detail)) : null;
    const help = t.help ? h('button.btn.sm', { type: 'button', onclick: () => HS.open(t.help) }, icon('external'), 'Otwórz playit.gg') : null;
    const rows = [];
    if (t.supported && !t.linked) {
      if (t.claim) {
        rows.push(
          h('div.host-wait', h('span.spinner'), h('div.grow', h('b', t.claim.opened ? 'Strona otwarta – kliknij na niej zgodę' : 'Dokończ w przeglądarce'), h('small', 'Zaloguj się na playit.gg (albo załóż darmowe konto) i zaakceptuj „Hammer Launcher”. To okno samo zobaczy, że gotowe.'))),
          h('div.row.host-acts', h('button.btn.sm', { type: 'button', onclick: () => HS.open(t.claim.url) }, icon('external'), 'Otwórz stronę jeszcze raz'), h('button.btn.ghost.sm', { type: 'button', onclick: () => attempt(() => api.host.tunnel('cancel')) }, 'Anuluj')),
        );
      } else {
        rows.push(
          h('p.muted', 'Żeby znajomi weszli z internetu, serwer potrzebuje adresu. Daje go za darmo playit.gg – łączysz launcher ze swoim kontem raz i na zawsze.'),
          steps('Kliknij przycisk – otworzy się strona playit.gg.', 'Zaloguj się albo załóż darmowe konto.', 'Kliknij zgodę. Gotowe – adres pojawi się tutaj.'),
          h('div.row.host-acts', h('button.btn.primary', { type: 'button', dataset: { act: 'link' }, onclick: (e) => link(e.currentTarget) }, icon('link'), 'Połącz z playit.gg')),
        );
      }
      if (t.message) rows.unshift(h('div.cloud-note.warn', icon('warning'), h('span', t.message)));
    } else if (t.supported) {
      const wait = live && !on && t.phase !== 'error';
      if (t.address) rows.push(h(`div.host-address${on ? '.on' : ''}`, HS.raw(h('code', { title: 'Adres serwera – znajomi wpisują go w grze: Tryb wieloosobowy → Dodaj serwer' }, address)), zone && own ? h('button.btn.ghost.sm.icon', { type: 'button', title: 'Zmień adres', 'aria-label': 'Zmień adres', dataset: { act: 'domain' }, onclick: () => domainDialog(s) }, icon('pen')) : null, h('span.chip', { class: on ? 'ok' : '' }, on ? 'działa' : wait ? 'łączę…' : 'zadziała po uruchomieniu')));
      else if (wait) rows.push(h('div.host-wait', h('span.spinner'), h('div.grow', h('b', t.progress != null ? `Pobieram program playit.gg – ${t.progress}%` : 'Czekam na adres z playit.gg…'), h('small', 'Pierwszy raz trwa to chwilę.'))));
      else if (t.phase !== 'error') rows.push(h('p.muted', s.autoAddress ? 'Adres pojawi się tutaj, gdy uruchomisz serwer.' : 'Publiczny adres jest wyłączony w Ustawieniach serwera – wejdą tylko osoby z Twojej sieci.'));
      if (t.phase === 'error' && live) rows.push(h('div.cloud-note.warn', icon('warning'), h('span', t.message)), h('div.row.host-acts', h('button.btn.sm', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => attempt(() => api.host.tunnel('retry'))) }, icon('refresh'), 'Spróbuj ponownie'), help), detail);
      // its own name: on its way (DNS needs a while), or not taken yet
      if (t.address && zone && !own && s.domain?.address && s.domain.waiting) rows.push(h('div.host-wait.host-soon', h('span.spinner'), h('div.grow', HS.raw(h('b', s.domain.address)), h('small', 'Własny adres Twojego serwera – zadziała za chwilę i pojawi się tutaj sam. Do tego czasu działa ten wyżej.'))));
      if (t.address)
        rows.push(
          h(
            'div.row.host-acts',
            h('button.btn.primary', { type: 'button', onclick: async () => {
              const inv = await attempt(() => api.host.invite(s.id));
              if (inv) copy(inv.link, 'Link zaproszenia skopiowany – wyślij go znajomym.');
            } }, icon('invite'), 'Kopiuj link zaproszenia'),
            h('button.btn', { type: 'button', onclick: () => copy(address, 'Adres serwera skopiowany.') }, icon('copy'), 'Kopiuj adres'),
          ),
          h('p.hint', 'Adres jest zawsze ten sam. Link zaproszenia sam przygotuje znajomemu grę w dobrej wersji w Hammer Launcherze; bez launchera wystarczy adres.'),
        );
    } else rows.push(h('p.muted', 'Publiczny adres działa na razie tylko w Windowsie. W domu wejdziecie adresem poniżej.'));
    const small = (ic, label, at) => (at ? h('button.host-lan', { type: 'button', title: 'Kliknij, żeby skopiować', onclick: () => copy(at, 'Adres serwera skopiowany.') }, icon(ic), h('span', label), HS.raw(h('code', at)), icon('copy')) : null);
    if (s.state === 'preparing' || s.state === 'starting') rows.push(h('p.hint', 'Gdy Windows zapyta o zaporę dla Javy, kliknij „Zezwól” – inaczej nie wejdą osoby z Twojej sieci domowej.'));
    rows.push(h('div.host-lans', own ? small('link', 'Zapasowy z playit.gg', t.address) : null, small('wifi', 'W tej samej sieci Wi-Fi', s.address.lan), small('monitor', 'Na tym komputerze', s.address.local)));
    return h(`section.card.host-address-card${on ? '.live' : ''}`, h('div.card-head', icon('invite'), h('h2.grow', 'Adres dla znajomych')), rows);
  }

  /** People who are not on the white list and tried to come in. */
  function knockCard(s) {
    if (!s.knocking.length) return null;
    const answer = (action, name) => (e) => HS.busy(e.currentTarget, () => attempt(() => api.host.person(s.id, action, name), action === 'allow' ? `${name} może już wejść – niech spróbuje jeszcze raz.` : null));
    return h(
      'section.card.host-knock',
      h('div.card-head', icon('bell'), h('h2.grow', 'Ktoś chce wejść')),
      s.knocking.map((k) => h('div.host-person', head(k.name), HS.raw(h('b.grow.ellipsis', k.name)), h('button.btn.primary.sm', { type: 'button', onclick: answer('allow', k.name) }, icon('user-check'), 'Wpuść'), h('button.btn.ghost.sm', { type: 'button', onclick: answer('ignore', k.name) }, 'Ignoruj'))),
      h('p.hint', 'Wpuszczaj tylko osoby, które znasz. Wpuszczony gracz może wchodzić, kiedy chce – cofniesz to w zakładce Gracze.'),
    );
  }
  const head = (name) => h('span.host-head', { 'aria-hidden': 'true' }, HS.raw(h('span', name.slice(0, 1).toUpperCase())));

  /* ── the tabs ── */

  function overview(el, s) {
    const live = s.state === 'running';
    clear(
      el,
      h(
        'div.host-cols',
        h(
          'div.host-main',
          s.error ? h('div.hub-note.err', icon('warning'), h('div.grow', h('b', 'Serwer się wyłączył'), h('small', s.error)), h('button.btn.sm', { type: 'button', onclick: () => page?.go('console') }, 'Konsola', icon('chevron-right'))) : null,
          s.restart ? h('div.hub-note', icon('refresh'), h('div.grow', h('b', 'Zmiany czekają na restart'), h('small', 'Zadziałają, gdy serwer uruchomi się od nowa.')), h('button.btn.sm', { type: 'button', disabled: !live, onclick: (e) => HS.busy(e.currentTarget, () => attempt(() => api.host.restart(s.id))) }, icon('refresh'), 'Uruchom ponownie')) : null,
          knockCard(s),
          addressCard(s),
        ),
        h(
          'div.host-side',
          h(
            'section.card',
            h('div.card-head', icon('users'), h('h2.grow', 'Na serwerze'), h('span.chip', `${s.players.length} / ${s.maxPlayers}`)),
            s.players.length
              ? s.players.map((p) => h('div.host-person', head(p.name), HS.raw(h('b.grow.ellipsis', p.name)), h('small.dim', fmt.duration(Date.now() - p.since))))
              : h('p.muted', live ? 'Pusto. Wejdź pierwszy i wyślij adres znajomym.' : offLine(s)),
          ),
          h(
            'section.card.host-facts',
            h('div.set-row', h('div.txt', h('small', 'Kto może wejść'), h('b', s.whitelist ? 'Tylko wpuszczeni' : 'Każdy, kto zna adres'))),
            h('div.set-row', h('div.txt', h('small', 'Pamięć dla serwera'), h('b', fmt.mb(s.memoryMb)))),
            h('p.hint', 'Serwer działa, dopóki launcher jest włączony. Okno możesz zamknąć – launcher zostanie w zasobniku obok zegara.'),
          ),
        ),
      ),
    );
    return null;
  }

  function consoleTab(el, s) {
    let follow = true;
    const box = h('div.console.host-console', { role: 'log', 'aria-live': 'off' });
    const line = (l) => HS.raw(h(`div.${l.line.startsWith('> ') ? 'l-mine' : l.level === 'error' ? 'l-err' : l.level === 'warn' ? 'l-warn' : 'l-info'}`, l.line));
    const blank = () => clear(box, h('div.l-dim', 'Uruchom serwer, a tutaj zobaczysz, co się na nim dzieje.'));
    box.addEventListener('scroll', () => (follow = box.scrollTop + box.clientHeight >= box.scrollHeight - 30));
    const input = h('input.input.code', { placeholder: 'Komenda, np. /time set day albo say Cześć!', maxLength: 1000, spellcheck: false, autocomplete: 'off', 'aria-label': 'Komenda serwera' });
    const history = HS.remember('host.commands') ?? [];
    let at = history.length;
    const run = async (text) => {
      const value = text.trim();
      if (!value) return;
      if (history.at(-1) !== value) history.push(value);
      at = history.length;
      HS.remember('host.commands', history.slice(-50));
      follow = true;
      await attempt(() => api.host.command(s.id, value));
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        run(input.value);
        input.value = '';
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        at = Math.min(history.length, Math.max(0, at + (e.key === 'ArrowUp' ? -1 : 1)));
        input.value = history[at] ?? '';
      }
    });
    const bar = h('div.host-command');
    const drawBar = () => {
      const now = get(s.id);
      const on = now?.state === 'running' || now?.state === 'starting';
      input.disabled = !on;
      for (const b of quick.querySelectorAll('button')) b.disabled = now?.state !== 'running';
      send.disabled = !on;
    };
    const send = h('button.btn.primary', { type: 'button', onclick: () => (run(input.value), (input.value = '')) }, icon('send'), 'Wyślij');
    const quick = h('div.host-quick', QUICK.map(([label, command, ic]) => h('button.btn.sm', { type: 'button', title: `/${command}`, onclick: () => run(command) }, icon(ic), label)), h('span.grow'), h('button.btn.ghost.sm', { type: 'button', onclick: () => attempt(() => api.host.folder(s.id)) }, icon('folder'), 'Folder serwera'));
    clear(bar, input, send);
    clear(el, h('div.host-console-tab', quick, box, bar));
    drawBar();
    let alive = true;
    api.host.log(s.id).then((lines) => {
      if (!alive) return;
      if (!lines.length) return blank();
      clear(box, lines.map(line));
      box.scrollTop = box.scrollHeight;
    });
    const off = api.on('host:log', ({ id, lines }) => {
      if (id !== s.id) return;
      if (box.firstChild?.classList?.contains('l-dim')) box.replaceChildren();
      box.append(...lines.map(line));
      while (box.childNodes.length > 1500) box.firstChild.remove();
      if (follow) box.scrollTop = box.scrollHeight;
    });
    const off2 = bus.on('host', drawBar);
    return () => {
      alive = false;
      off();
      off2();
    };
  }

  function playersTab(el, s) {
    let list = null;
    const box = h('div.host-main');
    const nick = h('input.input', { maxLength: 16, placeholder: 'nick w Minecrafcie', spellcheck: false, autocomplete: 'off', 'aria-label': 'Nick gracza' });
    const act = (action, name, done = null) => async (e) => {
      const res = await HS.busy(e?.currentTarget ?? add, () => attempt(() => api.host.person(s.id, action, name), done));
      if (res) {
        list = res;
        draw();
      }
      return Boolean(res);
    };
    const add = h('button.btn.primary', { type: 'button', onclick: async () => {
      const name = nick.value.trim();
      if (!name) return nick.focus();
      if (await act('allow', name, `${name} może wejść na serwer.`)()) nick.value = '';
      return undefined;
    } }, icon('user-plus'), 'Wpuść gracza');
    nick.addEventListener('keydown', (e) => e.key === 'Enter' && add.click());

    const row = (name, note, ...acts) => h('div.host-person', head(name), h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', name)), note ? h('small', note) : null), acts);
    const btn = (label, ic, action, name, { danger = false, done = null } = {}) => h(`button.btn.ghost.sm${danger ? '.danger' : ''}`, { type: 'button', onclick: act(action, name, done) }, icon(ic), label);
    function draw() {
      const now = get(s.id) ?? s;
      if (!list) return clear(box, [1, 2].map(() => h('div.skeleton', { style: { height: '120px' } })));
      const isOp = (name) => list.ops.some((x) => x.toLowerCase() === name.toLowerCase());
      const opBtn = (name) => (isOp(name) ? btn('Zabierz uprawnienia', 'close', 'deop', name) : btn('Daj uprawnienia', 'crown', 'op', name));
      const on = list.online;
      const cards = () => [
        knockCard(now),
        card(
          'users',
          'Teraz na serwerze',
          on.length ? on.map((p) => row(p.name, isOp(p.name) ? 'operator' : null, opBtn(p.name), btn('Wyrzuć', 'logout', 'kick', p.name), btn('Zbanuj', 'ban', 'ban', p.name, { danger: true }))) : h('p.muted', now.state === 'running' ? 'Nikogo teraz nie ma.' : offLine(now)),
        ),
        card(
          'user-check',
          'Wpuszczeni gracze',
          setRow('Wpuszczaj tylko graczy z tej listy', 'Wyłączone: wejdzie każdy, kto zna adres.', HS.saved(HS.toggle(now.whitelist), (v) => attempt(() => api.host.set(s.id, { fields: { 'white-list': v } })))),
          h('div.code-row.host-add', nick, add),
          list.whitelist.length ? list.whitelist.map((name) => row(name, [name === list.owner ? 'to Ty' : null, isOp(name) ? 'operator' : null].filter(Boolean).join(' · ') || null, opBtn(name), name === list.owner ? null : btn('Usuń z listy', 'trash', 'deny', name))) : h('p.muted', 'Lista jest pusta.'),
        ),
        list.banned.length ? card('ban', 'Zbanowani', list.banned.map((name) => row(name, null, btn('Odbanuj', 'undo', 'pardon', name)))) : null,
        h('p.hint', 'Operator może na serwerze wszystko: zmieniać tryb gry, rozdawać przedmioty i banować. Dawaj te uprawnienia tylko osobom, którym ufasz.'),
      ];
      // (somebody comes in while a nickname is being typed: the list is drawn anew, the keyboard stays in the field)
      return HS.keepTyping(nick, () => clear(box, cards()));
    }
    clear(el, box);
    draw();
    const read = () => api.host.people(s.id).then((res) => ((list = res), HS.afterPress(() => box.isConnected && draw())), () => null);
    read();
    const off = bus.on('host', read);
    return off;
  }

  function addonsTab(el, s) {
    const kind = KINDS[s.kind];
    let items = null;
    let query = '';
    const mine = h('div');
    const picksBox = h('div');
    const results = h('div.results');
    const have = () => new Set((items ?? []).flatMap((x) => [x.projectId, x.slug]).filter(Boolean));
    const locked = () => (get(s.id) ?? s).state !== 'stopped';
    const took = (res) => {
      if (!res) return;
      items = res.items ?? res;
      drawMine();
      drawPicks();
    };
    const install = (what, title) => (e) =>
      HS.busy(e.currentTarget, async () => {
        const res = await attempt(() => api.host.installAddon(s.id, what), () => `Dodano: ${title}.${locked() ? ' Zadziała po ponownym uruchomieniu serwera.' : ''}`);
        for (const w of res?.warnings ?? []) HS.toast('warning', w, 7000);
        took(res);
        if (query) search();
      });
    function drawMine() {
      if (!items) return clear(mine, h('div.skeleton', { style: { height: '90px' } }));
      const update = h('button.btn.sm', { type: 'button', disabled: locked(), title: locked() ? 'Najpierw zatrzymaj serwer' : null, onclick: (e) => HS.busy(e.currentTarget, async () => {
        const res = await attempt(() => api.host.updateAddons(s.id), (r) => (r.updated.length ? `Zaktualizowano: ${r.updated.join(', ')}.` : 'Wszystko jest aktualne.'));
        took(res);
      }) }, icon('arrow-up'), 'Aktualizuj wszystko');
      const file = h('button.btn.sm', { type: 'button', onclick: async () => took(await attempt(() => api.host.importAddons(s.id))) }, icon('import'), 'Dodaj plik .jar');
      return clear(
        mine,
        h(
          'section.card',
          h('div.card-head', icon(kind.icon), h('h2.grow', 'Na tym serwerze'), items.length ? update : null, file),
          items.length
            ? h('div.rows', items.map((x) => h(`div.installed-row${x.enabled ? '' : '.off'}`, h('div.pic', x.iconUrl ? h('img', { src: x.iconUrl, alt: '', loading: 'lazy' }) : icon('puzzle')), h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', x.title)), HS.raw(h('small.ellipsis', { style: { display: 'block' } }, x.versionNumber ?? x.file))), HS.toggle(x.enabled, async (v) => (took(await attempt(() => api.host.toggleAddon(s.id, x.file, v))), drawMine())), h('button.btn.ghost.sm.icon.danger', { type: 'button', title: 'Usuń', 'aria-label': `Usuń: ${x.title}`, onclick: async () => took(await attempt(() => api.host.removeAddon(s.id, x.file))) }, icon('trash')))))
            : h('p.muted', s.kind === 'paper' ? 'Nie ma tu jeszcze pluginów. Zacznij od polecanych poniżej.' : 'Nie ma tu jeszcze modów. Zacznij od polecanych poniżej.'),
        ),
      );
    }
    function drawPicks() {
      const got = have();
      const list = PICKS[s.kind].filter(([slug]) => !got.has(slug));
      clear(picksBox, list.length ? h('section.card', h('div.card-head', icon('star'), h('h2.grow', 'Polecane na start')), h('div.host-picks', list.map(([slug, title, text]) => h('div.host-pick', h('div.grow', HS.raw(h('b', title)), h('small', text)), h('button.btn.sm', { type: 'button', onclick: install({ projectId: slug }, title) }, icon('plus'), 'Dodaj'))))) : null);
    }
    let token = 0;
    async function search() {
      const my = ++token;
      if (!query) return clear(results);
      clear(results, [1, 2, 3].map(() => h('div.skeleton', { style: { height: '70px' } })));
      try {
        const res = await api.host.searchAddons(s.id, { query });
        if (my !== token) return undefined;
        const got = have();
        if (!res.hits?.length) return clear(results, HS.empty('search', 'Nic nie znaleziono', `Brak wyników dla Minecrafta ${s.mcVersion}. Spróbuj innej frazy.`));
        return clear(results, res.hits.map((p) => h('div.installed-row', h('div.pic', p.icon_url ? h('img', { src: p.icon_url, alt: '', loading: 'lazy' }) : icon('puzzle')), h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', p.title)), HS.raw(h('small.ellipsis', { style: { display: 'block' } }, p.description))), h('small.dim', icon('download'), ` ${fmt.compact(p.downloads)}`), got.has(p.project_id) ? HS.chip('Dodano', 'ok', 'check') : h('button.btn.sm.primary', { type: 'button', onclick: install({ projectId: p.project_id }, p.title) }, icon('plus'), 'Dodaj'))));
      } catch (err) {
        if (my !== token) return undefined;
        return clear(results, HS.empty('warning', 'Brak połączenia z Modrinth', err.message, h('button.btn', { type: 'button', onclick: () => search() }, icon('refresh'), 'Spróbuj ponownie')));
      }
    }
    const hint = s.kind === 'paper' ? 'Szukaj pluginów na Modrinth…' : 'Szukaj modów na Modrinth…';
    const field = h('input.input', { type: 'search', placeholder: hint, 'aria-label': hint });
    field.addEventListener('input', HS.debounce(() => ((query = field.value.trim()), search()), 350));
    clear(el, h('div.host-main', mine, picksBox, h('section.card', h('div.search', icon('search'), field), results), s.kind === 'fabric' ? h('p.hint', 'Mody, które dodają bloki albo moby, muszą mieć też gracze. Najprościej: zrób instancję z tymi modami i wyślij im jej przepis (Instancje → Udostępnij).') : null));
    drawMine();
    drawPicks();
    api.host.addons(s.id).then((list) => el.isConnected && took(list), () => null);
    let was = locked();
    return bus.on('host', () => {
      if (locked() === was) return;
      was = locked();
      drawMine();
    });
  }

  function worldTab(el, s) {
    let list = null;
    let size = null;
    const box = h('div.host-main');
    const off = () => (get(s.id) ?? s).state !== 'stopped';
    const need = () => (off() ? 'Najpierw zatrzymaj serwer' : null);
    async function newWorld() {
      const seed = h('input.input', { maxLength: 64, placeholder: 'puste = losowy świat', spellcheck: false });
      const go = h('button.btn.primary', { type: 'button' }, icon('seedling'), 'Zrób nowy świat');
      const m = HS.modal({ title: 'Nowy świat', icon: 'seedling', body: h('div.form', h('p.muted', 'Obecny świat serwera zostanie zapisany w kopiach, a serwer zacznie od nowa.'), HS.field('Ziarno świata (seed)', seed)), foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go] });
      go.onclick = () => HS.busy(go, async () => (await attempt(() => api.host.replaceWorld(s.id, { seed: seed.value }), 'Gotowe – nowy świat powstanie przy uruchomieniu serwera.')) && (m.close(), read()));
    }
    async function ownWorld() {
      const worlds = await worldChoices();
      if (!worlds.length) return HS.toast('info', 'Nie masz jeszcze żadnego świata w grze jednoosobowej.');
      let pick = worlds[0].value;
      const go = h('button.btn.primary', { type: 'button' }, icon('globe'), 'Wgraj na serwer');
      const m = HS.modal({ title: 'Mój świat na serwer', icon: 'globe', body: h('div.form', HS.field('Świat', HS.raw(HS.select(worlds, pick, (v) => (pick = v)))), h('p.hint', 'Serwer dostanie kopię, a jego obecny świat trafi do kopii zapasowych.')), foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go] });
      go.onclick = () =>
        HS.busy(go, async () => {
          const [instanceId, folder] = pick.split('\n');
          if (await attempt(() => api.host.replaceWorld(s.id, { world: { instanceId, folder } }), 'Świat jest na serwerze.')) (m.close(), read());
        });
      return undefined;
    }
    function toGame(e) {
      const fit = (state.instances ?? []).filter((i) => !i.pending);
      HS.menu(e.currentTarget, fit.map((i) => ({ node: HS.tile(i, 24), label: i.name, raw: true, hint: i.mcVersion, onClick: () => attempt(() => api.host.exportWorld(s.id, i.id), (r) => `Świat „${r.folder}” jest w instancji „${r.instance}”.`) })));
    }
    async function restore(b) {
      if (!(await HS.confirmDialog({ title: 'Przywrócić ten świat?', text: 'Serwer wróci do świata z tej kopii. Obecny świat też zostanie zapisany w kopiach, więc możesz to cofnąć.', confirm: 'Przywróć' }))) return;
      const res = await attempt(() => api.host.restoreBackup(s.id, b.file), 'Świat przywrócony.');
      if (res) ((list = res), draw());
    }
    function draw() {
      const now = get(s.id) ?? s;
      const busy = off();
      clear(
        box,
        now.working ? h('div.host-wait', h('span.spinner'), h('div.grow', h('b', now.working))) : null,
        card(
          'globe',
          'Świat serwera',
          h('p.muted', now.world ? (size ? `Zajmuje ${fmt.size(size.world)} · kopie: ${fmt.size(size.backups)}` : 'Liczę miejsce…') : 'Świat powstanie przy pierwszym uruchomieniu.'),
          h(
            'div.row.host-acts',
            h('button.btn', { type: 'button', disabled: busy, title: need(), onclick: ownWorld }, icon('import'), 'Wgraj świat z gry'),
            h('button.btn', { type: 'button', disabled: busy || !now.world, title: need(), onclick: toGame }, icon('export'), 'Kopiuj świat do gry'),
            h('button.btn', { type: 'button', disabled: busy, title: need(), onclick: newWorld }, icon('seedling'), 'Nowy świat'),
          ),
        ),
        h(
          'section.card',
          h('div.card-head', icon('archive'), h('h2.grow', 'Kopie zapasowe'), h('button.btn.sm', { type: 'button', onclick: () => attempt(() => api.host.folder(s.id, 'backups')) }, icon('folder'), 'Folder'), h('button.btn.sm.primary', { type: 'button', disabled: !now.world || Boolean(now.working) || now.state === 'starting' || now.state === 'stopping', onclick: (e) => HS.busy(e.currentTarget, async () => {
            const res = await attempt(() => api.host.backup(s.id), 'Kopia świata gotowa.');
            if (res) ((list = res.backups), draw(), read());
          }) }, icon('save'), 'Zrób kopię teraz')),
          !list
            ? h('div.skeleton', { style: { height: '60px' } })
            : list.length
              ? h('div.rows', list.map((b) => h('div.installed-row', h('div.pic', icon('archive')), h('div.grow', { style: { minWidth: 0 } }, h('b.ellipsis', fmt.dateTime(b.createdAt)), h('small', [fmt.size(b.size), b.auto ? 'zrobiona sama' : b.before ? 'sprzed zmiany świata' : null].filter(Boolean).join(' · '))), h('button.btn.sm', { type: 'button', disabled: busy, title: need(), onclick: () => restore(b) }, icon('history'), 'Przywróć'), h('button.btn.ghost.sm.icon.danger', { type: 'button', title: 'Usuń kopię', 'aria-label': 'Usuń kopię', onclick: async () => {
                  if (!(await HS.confirmDialog({ title: 'Usunąć tę kopię?', text: 'Trafi do Kosza na Twoim komputerze.', confirm: 'Usuń', danger: true }))) return;
                  const res = await attempt(() => api.host.removeBackup(s.id, b.file));
                  if (res) ((list = res), draw());
                } }, icon('trash')))))
              : h('p.muted', 'Nie ma jeszcze żadnej kopii.'),
          h('p.hint', 'Launcher sam robi kopię raz dziennie przed uruchomieniem serwera i trzyma 5 ostatnich.'),
        ),
      );
    }
    const read = () => Promise.all([api.host.backups(s.id).then((x) => (list = x)), api.host.usage(s.id).then((x) => (size = x))]).then(() => box.isConnected && draw(), () => null);
    clear(el, box);
    draw();
    read();
    let last = `${s.state}${s.working}${s.world}`;
    return bus.on('host', () => {
      const now = get(s.id);
      const key = now ? `${now.state}${now.working}${now.world}` : '';
      if (!now || key === last) return;
      last = key;
      draw();
      read();
    });
  }

  function settingsTab(el, s) {
    let data = null;
    let rules = null;
    const box = h('div.settings.host-settings');
    const save = async (patch) => {
      const res = await attempt(() => api.host.set(s.id, patch));
      if (res) data = res;
      return Boolean(res);
    };
    const field = (key, value) => save({ fields: { [key]: value } });
    /** Another name: the address stays (friends have it) unless the player wants it to follow. */
    async function rename(value) {
      const before = data.name;
      const now = get(s.id);
      if (!(await save({ name: value }))) return draw();
      draw();
      const next = nameIn(data.name);
      if (!zone || !now?.domain?.address || next === now.domain.name || next.length < window.HS_DOMAIN.MIN || data.name === before) return undefined;
      if (await HS.confirmDialog({ title: 'Zmienić też adres?', text: `Znajomi wchodzą teraz przez ${now.domain.address}. Możesz go zostawić albo zmienić na ${next}.${zone}.`, confirm: 'Zmień adres', cancel: 'Zostaw stary' })) {
        if (!(await attempt(() => api.host.domain(s.id, next), CHANGED))) domainDialog(get(s.id), next); // (taken – another one can be typed)
      }
      return undefined;
    }
    const text = (value, max, onSave, attrs = {}) => {
      const el2 = h('input.input', { value, maxLength: max, ...attrs });
      el2.addEventListener('change', () => onSave(el2.value));
      return el2;
    };
    const number = (key, min, max) => {
      const el2 = h('input.input.host-num', { type: 'number', min, max, value: data.fields[key] });
      // (500 players become the 100 the server file takes – the field says so too)
      return HS.saved(el2, async (n) => (await field(key, n)) && data.fields[key]);
    };
    const sw = (key) => HS.saved(HS.toggle(data.fields[key]), (v) => field(key, v));
    function draw() {
      const now = get(s.id) ?? s;
      if (!data) return clear(box, [1, 2, 3].map(() => h('div.skeleton', { style: { height: '160px' } })));
      const f = data.fields;
      const live = now.state === 'running';
      const idle = now.state === 'stopped';
      const memVal = h('b.host-mem', fmt.mb(data.memoryMb));
      const mem = HS.range(h('input', { type: 'range', min: 1024, max: data.maxMemory, step: 256, value: data.memoryMb, 'aria-label': 'Pamięć dla serwera' }));
      mem.addEventListener('input', () => (memVal.textContent = fmt.mb(Number(mem.value))));
      HS.saved(mem, (mb) => save({ memoryMb: mb }));
      const [first = '', second = ''] = String(f.motd ?? '').split('\n');
      const motd = async (a, b) => (await field('motd', b ? `${a}\n${b}` : a)) || draw(); // (not saved: the old text stands there again)
      const line2 = text(second, 59, () => motd(line1.value, line2.value), { 'aria-label': 'Druga linia opisu', placeholder: 'druga linia (opcjonalnie)' });
      const line1 = text(first, 59, () => motd(line1.value, line2.value), { 'aria-label': 'Pierwsza linia opisu' });
      const rule = ([key, on]) => setRow(...RULES[key], HS.toggle(on, async (v) => {
        const res = await attempt(() => api.host.setRule(s.id, key, v));
        if (res) rules = res;
        draw();
      }));
      return clear(
        box,
        now.restart ? h('div.hub-note', icon('refresh'), h('div.grow', h('b', 'Zmiany czekają na restart'), h('small', 'Zadziałają, gdy serwer uruchomi się od nowa.')), h('button.btn.sm', { type: 'button', disabled: !live, onclick: (e) => HS.busy(e.currentTarget, () => attempt(() => api.host.restart(s.id))) }, icon('refresh'), 'Uruchom ponownie')) : null,
        card(
          'sliders',
          'Gra',
          setRow('Nazwa serwera', 'Tak nazywa się tutaj i w zaproszeniach.', text(data.name, 32, (v) => rename(v))),
          setRow('Opis na liście serwerów', 'Znak § zmienia kolory, np. §6 to złoty.', h('div.host-motd', line1, line2)),
          setRow('Tryb gry', 'Dla nowych graczy.', HS.saved(HS.select(MODES, f.gamemode), (v) => field('gamemode', v))),
          setRow('Poziom trudności', null, HS.saved(HS.select(LEVELS, f.difficulty), (v) => field('difficulty', v))),
          setRow('Najwięcej graczy', null, number('max-players', 1, 100)),
          'pvp' in f ? setRow(...RULES.pvp, sw('pvp')) : null,
          setRow('Hardcore', 'Kto zginie, może już tylko oglądać.', sw('hardcore')),
          setRow('Latanie', 'Włączone: serwer nie wyrzuca graczy, którzy latają (np. z moda albo w elytrze przy lagach).', sw('allow-flight')),
          'enable-command-block' in f ? setRow('Bloki poleceń', null, sw('enable-command-block')) : null,
        ),
        card('book', 'Zasady gry', live ? (rules ? (Object.keys(rules).length ? Object.entries(rules).map(rule) : h('p.muted', 'Ta wersja gry nie podała swoich zasad.')) : h('div.skeleton', { style: { height: '90px' } })) : h('p.muted', 'Zmienisz je, gdy serwer działa – na przykład „Zachowaj ekwipunek po śmierci”.')),
        card(
          'shield',
          'Wejście na serwer',
          setRow('Wpuszczaj tylko graczy z listy', 'Listę masz w zakładce Gracze.', HS.saved(HS.toggle(f['white-list']), (v) => field('white-list', v))),
          setRow('Tylko konta premium', 'Zostaw włączone, jeśli możesz. Bez tego każdy może podać się za kogokolwiek – także za Ciebie, z Twoimi uprawnieniami.', HS.toggle(f['online-mode'], async (v) => {
            if (!v && !(await HS.confirmDialog({ title: 'Wpuszczać graczy bez konta premium?', text: 'Serwer przestanie sprawdzać, kto jest kim: obcy może wejść z Twoim nickiem i dostać Twoje uprawnienia. Zostaw włączoną listę wpuszczonych graczy i nie podawaj adresu publicznie.', confirm: 'Rozumiem, wyłącz', danger: true }))) return draw();
            await field('online-mode', v);
            return draw();
          })),
          setRow('Adres dla znajomych (playit.gg)', 'Wyłączone: wejdą tylko osoby z Twojej sieci domowej.', HS.saved(HS.toggle(data.autoAddress), (v) => save({ autoAddress: v }))),
          zone ? setRow('Własny adres', now.domain?.ready || now.domain?.waiting || !now.domain?.address ? 'Powstaje z nazwy serwera. Znajomi wpisują go w grze.' : 'Jeszcze nie działa – znajomi wchodzą adresem z playit.gg.', HS.raw(h('code.host-own', now.domain?.address ?? `${now.domain?.name ?? nameIn(data.name)}.${zone}`)), h('button.btn', { type: 'button', dataset: { act: 'domain' }, onclick: () => domainDialog(now) }, icon('pen'), 'Zmień')) : null,
          setRow('Pokazuj znajomym z launchera', 'Gdy grasz, znajomi widzą w zakładce Znajomi Twój serwer i przycisk „Dołącz”.', HS.saved(HS.toggle(data.showFriends), (v) => save({ showFriends: v }))),
          tunnel.linked ? setRow('Konto playit.gg', 'Połączone z tym launcherem.', h('button.btn', { type: 'button', onclick: async (e) => {
            const btn = e.currentTarget;
            if (await HS.confirmDialog({ title: 'Rozłączyć konto playit.gg?', text: 'Serwer straci adres dla znajomych, dopóki nie połączysz konta jeszcze raz.', confirm: 'Rozłącz' })) (await HS.busy(btn, () => attempt(() => api.host.tunnel('unlink')))) && draw();
          } }, icon('close'), 'Rozłącz')) : null,
        ),
        card(
          'gauge',
          'Wydajność',
          setRow('Pamięć dla serwera', `Dla tego komputera radzimy ${fmt.mb(data.recommended)}.`, h('div.host-mem-row', mem, memVal)),
          setRow('Zasięg widzenia', 'Ile chunków dookoła widzi gracz. Mniej = lżej dla komputera.', number('view-distance', 3, 32)),
          'simulation-distance' in f ? setRow('Zasięg działania', 'Jak daleko od gracza rosną uprawy i chodzą moby.', number('simulation-distance', 3, 32)) : null,
          setRow('Port', 'Zmieniaj tylko wtedy, gdy 25565 zajmuje inny program.', text(String(data.port), 5, (v) => save({ port: Number(v) }).then(draw), { inputMode: 'numeric' })),
        ),
        card(
          'wrench',
          'Serwer i pliki',
          setRow('Wersja gry', `Teraz: ${s.mcVersion}. Przed zmianą launcher zrobi kopię świata, a starsze pluginy lub mody mogą wymagać aktualizacji.`, h('button.btn', { type: 'button', disabled: !idle, title: idle ? null : 'Najpierw zatrzymaj serwer', onclick: () => versionDialog(s) }, icon('arrow-up'), 'Zmień wersję')),
          setRow('Napraw pliki serwera', 'Pobiera je od nowa i uruchamia serwer. Świat i ustawienia zostają.', h('button.btn', { type: 'button', disabled: !idle, title: idle ? null : 'Najpierw zatrzymaj serwer', onclick: () => start(s, { repair: true }) }, icon('wrench'), 'Napraw')),
          setRow('Folder serwera', 'Wszystkie pliki, także pluginów.', h('button.btn', { type: 'button', onclick: () => attempt(() => api.host.folder(s.id)) }, icon('folder'), 'Otwórz folder')),
          setRow('Usuń serwer', 'Razem ze światem i kopiami. Trafi do Kosza.', h('button.btn.danger', { type: 'button', disabled: !idle, title: idle ? null : 'Najpierw zatrzymaj serwer', onclick: async () => {
            if (!(await HS.confirmDialog({ title: `Usunąć serwer „${s.name}”?`, text: 'Zniknie jego świat, kopie, ustawienia i dodatki. Trafią do Kosza na Twoim komputerze.', confirm: 'Usuń serwer', danger: true }))) return;
            if (await attempt(() => api.host.remove(s.id), 'Serwer usunięty.')) HS.remember('host.tab', 'overview');
          } }, icon('trash'), 'Usuń serwer')),
        ),
      );
    }
    clear(el, box);
    draw();
    const readRules = () => ((get(s.id) ?? s).state === 'running' ? api.host.rules(s.id).then((r) => ((rules = r), box.isConnected && draw()), () => null) : (rules = null));
    api.host.settings(s.id).then((d) => ((data = d), box.isConnected && draw()), () => null);
    readRules();
    const rest = () => `${tunnel.linked} ${zone} ${JSON.stringify((get(s.id) ?? s).domain)}`; // the account and the address
    let last = s.state;
    let restart = s.restart;
    let before = rest();
    return bus.on('host', () => {
      const now = get(s.id);
      if (!now || (now.state === last && now.restart === restart && rest() === before)) return;
      if (now.state !== last) {
        rules = null;
        readRules();
      }
      last = now.state;
      restart = now.restart;
      before = rest();
      if (!box.contains(document.activeElement) || !document.activeElement.matches('input:not([type=checkbox]),textarea')) draw();
    });
  }

  async function versionDialog(s) {
    const list = await attempt(() => versionsOf(s.kind));
    if (!list) return;
    const newer = list.slice(0, Math.max(0, list.indexOf(s.mcVersion)));
    if (!newer.length) return HS.toast('ok', 'Ten serwer ma już najnowszą wersję.');
    let pick = newer[0];
    const go = h('button.btn.primary', { type: 'button' }, icon('arrow-up'), 'Zmień wersję');
    const m = HS.modal({ title: 'Nowsza wersja gry', icon: 'arrow-up', body: h('div.form', HS.field('Wersja Minecrafta', HS.select(newer.map((v) => ({ value: v, label: v })), pick, (v) => (pick = v))), h('p.hint', 'Świata nie da się potem cofnąć do starszej wersji – dlatego launcher najpierw zrobi jego kopię.')), foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go] });
    go.onclick = () => HS.busy(go, async () => (await attempt(() => api.host.changeVersion(s.id, pick), () => `Serwer ma teraz Minecrafta ${pick}.`)) && (m.close(), page?.redraw()));
  }

  /* ── the page ── */
  const TABS = [
    ['overview', 'Przegląd', 'compass', overview],
    ['console', 'Konsola', 'terminal', consoleTab],
    ['players', 'Gracze', 'users', playersTab],
    ['addons', null, 'puzzle', addonsTab],
    ['world', 'Świat', 'globe', worldTab],
    ['settings', 'Ustawienia', 'sliders', settingsTab],
  ];
  let page = null; // the open page: { go(tab), redraw() }

  function render(root) {
    let tab = HS.remember('host.tab') ?? 'overview';
    let stopTab = null;
    let shown = null; // which server and tab the body was drawn for
    const headEl = h('div.hub-head');
    const tabsEl = h('div.hub-tabs', { role: 'tablist', 'aria-label': 'Części serwera' });
    const body = h('div.hub-body', { role: 'tabpanel' });
    const current = onPage;
    const tabsOf = (s) => TABS.filter(([id]) => id !== 'addons' || KINDS[s.kind].tab).map(([id, label, ic, fn]) => [id, label ?? KINDS[s.kind].tab, ic, fn]);

    function drawHead(s) {
      const pct = s.progress?.percent;
      const off = s.state === 'stopped';
      const slow = s.state === 'stopping' && s.stoppingSince && Date.now() - s.stoppingSince > 60_000;
      clear(
        headEl,
        h(
          'div.hub-top',
          h(
            'button.hub-switch',
            { type: 'button', title: 'Twoje serwery', 'aria-label': 'Twoje serwery', onclick: (e) => HS.menu(e.currentTarget, [...servers.map((x) => ({ icon: 'server', label: x.name, raw: true, hint: x.state === 'stopped' ? x.mcVersion : 'działa', on: x.id === s.id, onClick: () => (HS.remember('host.id', x.id), bus.emit('host')) })), '-', { icon: 'plus', label: 'Nowy serwer…', onClick: () => createDialog() }]) },
            h(`span.hub-tile.host-tile${off ? '' : '.live'}`, h('span.tile', { style: { '--s': '60px' } }, icon('server'))),
            h('span.hub-name', HS.raw(h('h1.ellipsis', s.name)), h('small', gameLine(s))),
            icon('chevron-down'),
          ),
          h(
            'div.hub-actions',
            s.state === 'running' ? h('button.btn.big', { type: 'button', onclick: (e) => join(s, e.currentTarget) }, icon('gamepad'), h('span', 'Wejdź')) : null,
            off
              ? h('button.btn.big.primary.hub-play', { type: 'button', disabled: Boolean(s.working), dataset: { act: 'start' }, onclick: () => start(s) }, icon('power'), 'Uruchom serwer')
              : slow
                ? h('button.btn.big.danger.hub-play', { type: 'button', title: 'To, czego serwer nie zdążył zapisać, przepadnie.', onclick: () => attempt(() => api.host.kill(s.id)) }, icon('close'), 'Zamknij na siłę')
                : h('button.btn.big.danger.hub-play', { type: 'button', disabled: s.state === 'stopping', dataset: { act: 'stop' }, onclick: () => stop(s) }, s.state === 'stopping' ? h('span.spinner') : icon('stop'), 'Zatrzymaj'),
          ),
        ),
        h(
          'div.hub-chips.host-chips',
          h(`span.host-state.${s.state}`, stateDot(s), h('b', s.working ?? STATES[s.state])),
          s.progress && !off ? h('span.host-progress', h('span', s.progress.label), pct != null ? h('b', `${pct}%`) : null) : null,
          s.beta ? h('span.chip', { title: 'Paper wydał na tę wersję gry dopiero wersje testowe – rób kopie świata.' }, icon('warning'), 'Testowa wersja serwera') : null,
          s.state === 'running' ? HS.chip(`${s.players.length} / ${s.maxPlayers}`, s.players.length ? 'ok' : null, 'users') : null,
          s.state === 'running' && s.startedAt ? h('span.chip', icon('clock'), h('span', { dataset: { since: s.startedAt } }, fmt.duration(Date.now() - s.startedAt))) : null,
          tunnel.phase === 'online' && s.state === 'running' ? HS.chip('Widoczny z internetu', 'ok', 'globe') : null,
        ),
        s.progress && !off ? h(`div.progress${pct == null ? '.indeterminate' : ''}`, h('i', { style: { '--w': `${pct ?? 0}%` } })) : null,
      );
    }
    function drawTabs(s) {
      clear(tabsEl, tabsOf(s).map(([id, label, ic]) => h(`button.hub-tab${tab === id ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), tabindex: tab === id ? '0' : '-1', dataset: { tab: id }, onclick: () => go(id) }, icon(ic), h('span', label), id === 'players' && s.knocking.length ? h('i.hub-tab-dot', { title: 'Ktoś chce wejść' }) : null, id === 'console' && s.error ? h('i.hub-tab-dot.err', { title: 'Serwer się wyłączył' }) : null)));
    }
    tabsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const list = tabsOf(current()).map((t) => t[0]);
      e.preventDefault();
      go(list[(list.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length]);
      tabsEl.querySelector('.hub-tab.on')?.focus();
    });
    function mount(s) {
      stopTab?.();
      const now = `${s.id}|${tab}`;
      // only a tab that was just opened fades in – „Przegląd” drawn again after a change must not blink
      const pane = h(`div.hub-pane${shown === now ? '.same' : ''}`, { dataset: { tab } });
      clear(body, pane);
      shown = now;
      stopTab = (tabsOf(s).find((t) => t[0] === tab)?.[3] ?? overview)(pane, s) ?? null;
    }
    function go(id) {
      tab = HS.remember('host.tab', id);
      draw();
    }
    let kept = '';
    function draw({ force = false } = {}) {
      if (!servers) return clear(root, h('div.page', HS.pageHead({ icon: 'tower', title: 'Mój serwer' }), h('div.skeleton', { style: { height: '320px' } })));
      const s = current();
      if (!s) {
        stopTab?.();
        stopTab = null;
        shown = null;
        return clear(root, h('div.page', HS.pageHead({ icon: 'tower', title: 'Mój serwer', text: 'Własny serwer Minecraft na Twoim komputerze – dla Ciebie i znajomych.' }), welcome()));
      }
      if (!tabsOf(s).some((t) => t[0] === tab)) tab = 'overview';
      if (!headEl.isConnected) clear(root, h('div.page.hub', headEl, tabsEl, body));
      drawHead(s);
      drawTabs(s);
      const key = JSON.stringify([s, tunnel]);
      // „Przegląd” is drawn whole when something on it changed; the other tabs keep themselves up to date.
      if (force || shown !== `${s.id}|${tab}` || (tab === 'overview' && key !== kept)) mount(s);
      kept = key;
      return undefined;
    }
    page = { go, redraw: () => draw({ force: true }) };
    draw();
    load().catch((err) => servers ?? ((servers = []), HS.toast('err', err?.message ?? String(err), 6500), draw()));
    const off = bus.on('host', () => HS.afterPress(draw));
    const clock = setInterval(() => {
      const el = headEl.querySelector('[data-since]');
      if (el) el.textContent = fmt.duration(Date.now() - Number(el.dataset.since));
    }, 20_000);
    return () => {
      page = null;
      clearInterval(clock);
      stopTab?.();
      off();
    };
  }

  /** For the menu, „Teraz” and Szukaj: the servers as they are now. */
  HS.hostUi = { load, active, onPage, tunnel: () => tunnel, list: () => servers ?? [], create: createDialog, open: (id, tab) => (id && HS.remember('host.id', id), tab && HS.remember('host.tab', tab), HS.go('host')), stop };
  HS.views.host = { title: 'Mój serwer', icon: 'tower', render };
})();
