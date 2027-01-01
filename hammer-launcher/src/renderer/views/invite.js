'use strict';
/* Zaproszenia – "join this server" links (hammer://join?… and the shop page …/join?…): the window that asks the
   player what to do with one, pasting one in („Mam zaproszenie”), making one („Zaproś”) – and Polecane serwery,
   whose „Graj” goes through the same question. Nothing from a link happens before the player confirms. */

(() => {
  const { api, h, clear, icon, fmt, LOADERS, bus, state, attempt } = HS;

  const loaderName = (loader) => LOADERS[loader]?.name ?? loader;
  const gameLine = (mc, loader) => [mc ? `Minecraft ${mc}` : null, loader ? loaderName(loader) : null].filter(Boolean).join(' · ');
  const players = (s) => `${fmt.num(s.players?.online ?? 0)} / ${(s.players?.max ?? 0) >= 100_000 ? fmt.compact(s.players.max) : fmt.num(s.players?.max ?? 0)}`;

  /**
   * A picture from an address that came with a link or from the shop: https only. Without one (or when it does
   * not load) the server's own icon from its ping answer is shown, else a plain symbol.
   */
  function remotePic(url, fallback, favicon = null) {
    const el = h('div.pic');
    const local = () => clear(el, typeof favicon === 'string' && favicon.startsWith('data:image/png;base64,') ? h('img', { src: favicon, alt: '' }) : icon(fallback));
    if (typeof url === 'string' && /^https:\/\//.test(url)) {
      const img = h('img', { src: url, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
      img.onerror = local;
      el.append(img);
    } else local();
    return el;
  }

  /**
   * The invitation window. `info` comes from the launcher (api.invite.read): the checked link, the modpack it asks
   * for, the instances that fit and what a new one would be. The player picks where the server goes and confirms;
   * the window then ends with „Graj”.
   */
  function open(info) {
    const { invite, pack, fits, create } = info;
    let choice = fits[0]?.id ?? ''; // '' = a new instance
    const title = invite.name ?? invite.server;
    const body = h('div.form');
    const bar = HS.taskBar('modpack');
    const go = h('button.btn.primary', { type: 'button' });
    const cancel = h('button.btn.ghost', { type: 'button' }, 'Anuluj');
    const m = HS.modal({ title: 'Zaproszenie na serwer', icon: 'invite', body, foot: [cancel, go], onClose: () => bar.stop() });
    cancel.onclick = () => m.close();
    const foot = m.box.querySelector('.modal-foot');

    const drawGo = () => clear(go, icon(choice ? 'plus' : pack ? 'download' : 'cube'), choice ? 'Dodaj serwer' : pack ? 'Zainstaluj paczkę i dodaj serwer' : 'Utwórz instancję i dodaj serwer');

    /** `typed`: the name is the player's own (an instance) – the English version leaves it alone. */
    function option(value, pic, name, detail, typed = false) {
      const radio = h('input', {
        type: 'radio',
        name: 'invite-target',
        checked: choice === value,
        onchange: () => {
          choice = value;
          drawGo();
        },
      });
      return h('label.clean-row.pick-row', radio, pic, h('div.grow', typed ? HS.raw(h('b.ellipsis', name)) : h('b.ellipsis', name), h('small.ellipsis', detail)));
    }

    function draw() {
      const asks = gameLine(invite.mc ?? pack?.mc, invite.loader ?? pack?.loader);
      clear(
        body,
        h(
          'div.invite-head',
          remotePic(invite.icon, 'server'),
          // (a server's own name stays as it is – „Świat gracza <nick>”, the name the launcher gives a world opened with e4mc, is translated)
          h('div.grow', /^Świat gracza \w{1,16}$/.test(title) ? h('b.ellipsis', { title }, title) : HS.raw(h('b.ellipsis', { title }, title)), HS.raw(h('code', invite.server)), h('div.chip-row', asks ? HS.chip(asks, 'accent', 'cube') : HS.chip('dowolna wersja gry', null, 'cube'))),
        ),
        // A friend's world opened through e4mc („Graj ze znajomymi”): it is there only while the friend plays.
        /\.e4mc\.link(?::\d+)?$/i.test(invite.server) ? h('div.cloud-note', icon('users'), h('span', 'To świat znajomego otwarty przez e4mc – działa tylko wtedy, gdy znajomy gra w nim z otwartym światem. Potrzebujesz tej samej wersji Minecrafta, a do świata z modami – tych samych modów co on.')) : null,
        pack
          ? h(
              'div.installed-row',
              remotePic(pack.iconUrl, 'box'),
              h('div.grow', { style: { minWidth: 0 } }, h('b.ellipsis', `Paczka modów: ${pack.title}`), h('small.ellipsis', { style: { display: 'block' } }, [pack.author ? `od ${pack.author}` : null, pack.version ? `wersja ${pack.version}` : null, 'z Modrinth'].filter(Boolean).join(' · '))),
            )
          : null,
        h(
          'div.field',
          h('span', 'Do której instancji dodać ten serwer?'),
          h(
            'div.pick-list',
            fits.map((f) => option(f.id, HS.tile(f, 40), f.name, [gameLine(f.mcVersion, f.loader === 'vanilla' ? null : f.loader), f.hasPack ? 'z tą paczką modów' : null, f.hasServer ? 'ma już ten serwer' : null].filter(Boolean).join(' · '), true)),
            option('', h('div.pic', icon('plus')), 'Utwórz nową instancję', [gameLine(create.mc, create.loader), pack ? `launcher pobierze paczkę „${pack.title}” z Modrinth` : null].filter(Boolean).join(' · ')),
          ),
          !fits.length && asks ? h('div.hint', `Żadna z Twoich instancji nie ma: ${asks} – launcher przygotuje nową.`) : null,
        ),
        bar.el,
        h('p.hint', 'Launcher tylko doda serwer do listy wybranej instancji – nic się nie uruchomi, dopóki nie klikniesz „Graj”. Otwieraj zaproszenia od osób, którym ufasz.'),
      );
      drawGo();
    }

    function drawDone(res) {
      const i = res.instance;
      const running = state.running.has(i.id);
      const note = (...parts) => {
        const el = HS.empty(...parts);
        el.classList.add('done-note');
        return el;
      };
      clear(
        body,
        note(
          'check-circle',
          res.created ? `Instancja „${i.name}” jest gotowa` : res.added ? 'Serwer dodany' : 'Ten serwer już tu jest',
          `${res.added ? `Serwer „${res.name}” jest na liście instancji „${i.name}”` : `Serwer „${res.name}” był już na liście instancji „${i.name}”`} (${gameLine(i.mcVersion, i.loader === 'vanilla' ? null : i.loader)}). Kliknij „Graj”, a launcher uruchomi grę i od razu połączy z ${res.server}.`,
        ),
      );
      clear(
        foot,
        h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'),
        h('button.btn.primary', { type: 'button', disabled: running, title: running ? 'Ta instancja już działa' : '', onclick: () => (m.close(), HS.play(i.id, { server: res.server })) }, icon('play'), 'Graj'),
      );
    }

    go.onclick = () =>
      HS.busy(go, async () => {
        cancel.disabled = true;
        for (const input of body.querySelectorAll('input')) input.disabled = true;
        const res = await attempt(() => api.invite.accept(info.token, { instanceId: choice || null }));
        cancel.disabled = false;
        if (!res) return m.box.isConnected ? draw() : undefined;
        if (res.created) state.settings = await api.settings.get();
        await state.refreshInstances().catch(() => null);
        if (res.created) bus.emit('settings', state.settings);
        bus.emit('servers', { instanceId: res.instance.id });
        if (m.box.isConnected) return drawDone(res);
        // The window was closed meanwhile (a modpack downloads for minutes): the instance and the server are there
        // all the same – the lists above know it already, and this says so.
        const i = res.instance;
        const text = res.created ? `Instancja „${i.name}” jest gotowa – serwer „${res.name}” jest na jej liście.` : res.added ? `Serwer „${res.name}” jest na liście instancji „${i.name}”.` : `Serwer „${res.name}” był już na liście instancji „${i.name}”.`;
        return HS.toast('ok', text, 9000, state.running.has(i.id) ? null : { label: 'Graj', onClick: () => HS.play(i.id, { server: res.server }) });
      });
    draw();
  }

  /** A link that was clicked (the system started the launcher with it) or „Graj” on a featured server. */
  async function fromLink(input) {
    const info = await attempt(() => api.invite.read(input));
    if (info) open(info);
    return Boolean(info);
  }

  /* ── Znajomi → „Dołącz do gry” ── */

  /**
   * „Dołącz do gry” for a friend in a game (Znajomi): asks the launcher (api.invite.friend) where the friend plays,
   * which version to recommend and which instances fit, and opens the window. `friend`: { mc, name } from the list.
   */
  async function joinFriend(friend) {
    const info = await attempt(() => api.invite.friend(friend.mc));
    if (info) friendWindow(info);
    return Boolean(info);
  }

  /**
   * The window: the friend and the recommended version on top, where they play (the server with who is online, or a
   * plain note when that is not known – with a field for an address), the player's instances – the ones with the
   * friend's version first, then a new one with it, then the other versions. „Dołącz” puts the server on the chosen
   * instance's list (a new instance is made first) and starts the game straight into it.
   */
  function friendWindow(start) {
    let info = start;
    const nick = info.friend.name;
    let answer = info.ping ?? null; // the server's ping answer (null: not asked yet)
    let choice = null; // an instance id, '' = a new instance
    let alive = true;
    const body = h('div.form.fj');
    const go = h('button.btn.primary', { type: 'button' });
    const cancel = h('button.btn.ghost', { type: 'button' }, 'Anuluj');
    const m = HS.modal({ title: `Dołącz do gry: ${nick}`, icon: 'gamepad', body, foot: [cancel, go], onClose: () => (alive = false) });
    cancel.onclick = () => m.close();
    const whereEl = h('div.fj-where-box'); // the friend's server, or the note that says why it is not known
    const typedEl = h('div.fj-where-box'); // the server the player typed and checked (under the field)
    const listEl = h('div');
    const noteEl = h('div');

    // The address field – for a friend whose server is not known. Made once, so typing survives every redraw.
    const input = h('input.input.code', { placeholder: 'np. mc.hypixel.net', maxLength: 260, spellcheck: false, autocomplete: 'off', 'aria-label': 'Adres serwera' });
    const check = h('button.btn', { type: 'button', title: 'Sprawdź serwer i jego wersję' }, icon('search'), 'Sprawdź');
    const field = h('div.field.fj-field', h('span', 'Adres serwera (jeśli go znasz)'), h('div.code-row', input, check));
    input.addEventListener('input', () => {
      // a typed address that changed since „Sprawdź”: its card goes until it is checked again
      if (info.typed && input.value.trim() !== info.address) clear(typedEl);
      drawList();
      drawGo();
    });
    input.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), check.click()));
    check.onclick = () =>
      HS.busy(check, async () => {
        const value = input.value.trim();
        if (!value) return input.focus();
        const next = await attempt(() => api.invite.friend(info.friend.mc, { server: value }));
        if (!next || !alive) return;
        info = next;
        answer = info.ping ?? null;
        draw();
      });

    const asksAddress = () => ['hidden', 'unlisted', 'unknown'].includes(info.where);
    const typed = () => (asksAddress() ? input.value.trim() : '');
    const address = () => (asksAddress() ? typed() : info.address);
    const usable = () => info.instances.filter((i) => !i.running);

    /** The pick the window starts with: an instance with the friend's version, else a new one with it, else the first. */
    function firstChoice() {
      if (choice !== null && (choice === '' || usable().some((i) => i.id === choice))) return choice;
      const same = usable().find((i) => i.match === 'same');
      if (same) return same.id;
      return info.game.mc ? '' : (usable()[0]?.id ?? '');
    }

    function versionBox() {
      const g = info.game;
      // why this version – a server's own words („Requires MC 1.8 / 1.21”) stay as they are
      const why = g.from === 'friend' ? h('small.fj-why', `taka jak u ${nick}`) : g.from === 'server' ? h('small.fj-why', 'tę wersję podaje serwer') : g.serverText ? h('small.fj-why', h('span', 'Serwer podaje:'), ' ', HS.raw(h('span', g.serverText))) : h('small.fj-why', `${nick} nie przesłał wersji – zapytaj, na jakiej gra`);
      return h(
        `div.fj-ver${g.mc ? '' : '.unknown'}`,
        h('small.fj-ver-label', icon('star'), h('span', 'Polecana wersja')),
        h('b', g.mc ? `Minecraft ${g.mc}` : 'Nieznana'),
        g.mc && g.loader && g.loader !== 'vanilla' ? h('div.fj-ver-meta', HS.chip(loaderName(g.loader), 'accent', 'cube'), why) : why,
      );
    }

    const PLACE = { server: 'W grze na serwerze', hosting: 'W grze · świat dla znajomych', world: 'W grze · świat jednoosobowy', hidden: 'W grze · serwer ukryty', unlisted: 'W grze na serwerze', unknown: 'W grze' };
    function hero() {
      return h('div.fj-hero', h('div.fj-avatar', HS.head({ name: nick }, 54), h('i.fdot.playing')), h('div.grow.fj-who', HS.raw(h('b.ellipsis', nick)), h('small.ellipsis', PLACE[info.where] ?? 'W grze')), versionBox());
    }

    /** The card of a server: its icon, the address and who is online right now. */
    function serverCard(label, hosting = false) {
      return h(
        'div.invite-head.fj-where',
        remotePic(null, hosting ? 'users' : 'server', answer?.favicon),
        h('div.grow', h('small.fj-label', label), HS.raw(h('code', info.address)), hosting ? null : online(answer)),
      );
    }

    /** Where the friend plays: the server (with who is online right now), or a note that says what to do. */
    function drawWhere() {
      clear(typedEl, info.typed && info.address ? serverCard('Serwer, który wpisałeś') : null);
      if (info.address && !info.typed) {
        const hosting = info.where === 'hosting';
        return clear(
          whereEl,
          serverCard(hosting ? 'Świat otwarty dla znajomych' : `Serwer, na którym gra ${nick}`, hosting),
          hosting ? h('div.cloud-note', icon('users'), h('span', 'To świat znajomego otwarty przez e4mc – działa tylko wtedy, gdy znajomy gra w nim z otwartym światem. Potrzebujesz tej samej wersji Minecrafta, a do świata z modami – tych samych modów co on.')) : null,
        );
      }
      const notes = {
        world: ['users', `${nick} gra sam w świecie jednoosobowym. Żeby do niego dołączyć, musi otworzyć świat dla znajomych – w Hammer Launcherze: „Graj ze znajomymi”. Wtedy kliknij „Dołącz do gry” jeszcze raz.`],
        hidden: ['eye-off', `${nick} nie pokazuje serwera – zapytaj, gdzie gra, albo wpisz adres poniżej.`],
        unlisted: ['server', `${nick} gra na serwerze, którego adresu launcher nie zna (np. w swojej sieci domowej) – zapytaj o adres i wpisz go poniżej.`],
        unknown: ['info', `Nie widać, gdzie gra ${nick} – ma starszą wersję launchera. Zapytaj o adres serwera i wpisz go poniżej.`],
      };
      const [ic, text] = notes[info.where] ?? notes.unknown;
      return clear(whereEl, h(`div.cloud-note${info.where === 'world' ? '.warn' : ''}`, icon(ic), h('span', text)));
    }

    function option(value, pic, name, detail, { typedName = false, chip = null, off = false } = {}) {
      const radio = h('input', {
        type: 'radio',
        name: 'friend-join-target',
        checked: choice === value,
        disabled: off,
        onchange: () => {
          choice = value;
          drawNote();
          drawGo();
        },
      });
      return h(`label.clean-row.pick-row${off ? '.off' : ''}`, radio, pic, h('div.grow', h('div.row.title', typedName ? HS.raw(h('b.ellipsis', name)) : h('b.ellipsis', name), chip), h('small.ellipsis', detail)));
    }

    function drawList() {
      const g = info.game;
      const fits = HS.chip('Pasuje', 'ok', 'check');
      const row = (i) =>
        option(i.id, HS.tile(i, 40), i.name, [gameLine(i.mcVersion, i.loader === 'vanilla' ? null : i.loader), i.running ? 'gra w niej już działa' : null, i.hasServer ? 'ma już ten serwer' : null].filter(Boolean).join(' · '), {
          typedName: true,
          chip: i.match === 'same' ? fits.cloneNode(true) : null,
          off: i.running,
        });
      const fresh = option(
        '',
        h('div.pic.fj-new', icon('plus')),
        `Utwórz nową instancję – Minecraft ${info.create.mc} (${loaderName(info.create.loader)})`,
        address() ? 'Launcher pobierze grę, doda serwer i od razu ją uruchomi.' : 'Launcher pobierze grę i od razu ją uruchomi.',
        { chip: g.mc && info.create.mc === g.mc ? fits.cloneNode(true) : null },
      );
      const same = info.instances.filter((i) => i.match === 'same');
      const rest = info.instances.filter((i) => i.match !== 'same');
      const group = (ic, text, other = false) => h(`div.fj-group${other ? '.other' : ''}`, icon(ic), h('span', text));
      clear(
        listEl,
        h(
          'div.field',
          h('span', 'Którą instancją dołączyć?'),
          h(
            'div.pick-list',
            g.mc ? [group('check-circle', `Pasują – Minecraft ${g.mc}`), same.map(row), fresh, rest.length ? [group('warning', 'Inne wersje – mogą się nie połączyć', true), rest.map(row)] : null] : [rest.map(row), fresh],
          ),
        ),
      );
    }

    /** A warning under the list when the picked instance has another version than the recommended one. */
    function drawNote() {
      const i = info.instances.find((x) => x.id === choice);
      const g = info.game;
      if (!i || !g.mc || i.match !== 'other') return clear(noteEl);
      const text = g.from === 'friend'
        ? `Ta instancja ma Minecrafta ${i.mcVersion}, a ${nick} gra na ${g.mc}. Inna wersja może się nie połączyć – lepiej wybierz instancję z wersją ${g.mc} albo utwórz nową.`
        : `Ta instancja ma Minecrafta ${i.mcVersion}, a serwer podaje ${g.mc}. Inna wersja może się nie połączyć – lepiej wybierz instancję z wersją ${g.mc} albo utwórz nową.`;
      return clear(noteEl, h('div.cloud-note.warn', icon('warning'), h('span', text)));
    }

    function drawGo() {
      const joining = Boolean(address());
      clear(go, icon(choice ? 'play' : 'download'), joining ? (choice ? 'Dołącz' : 'Utwórz instancję i dołącz') : choice ? 'Uruchom grę' : 'Utwórz instancję i graj');
    }

    function draw() {
      choice = firstChoice();
      clear(
        body,
        hero(),
        whereEl,
        asksAddress() ? [field, typedEl] : null,
        listEl,
        noteEl,
        h('p.hint', address() ? 'Launcher doda serwer do listy wybranej instancji i od razu uruchomi grę – połączy Cię z tym samym serwerem co znajomego.' : 'Launcher uruchomi wybraną instancję. Na serwer wejdziesz z menu gry, gdy poznasz jego adres.'),
      );
      drawWhere();
      drawList();
      drawNote();
      drawGo();
      // who is on the server right now (the launcher asked already when it needed the version)
      const at = info.address;
      if (at && !answer && info.where !== 'hosting') {
        api.server.ping(at).then(
          (a) => alive && info.address === at && ((answer = a), drawWhere()),
          () => alive && info.address === at && ((answer = { online: false }), drawWhere()),
        );
      }
    }

    go.onclick = () =>
      HS.busy(go, async () => {
        const lock = [cancel, check, input, ...body.querySelectorAll('input')];
        lock.forEach((el) => (el.disabled = true));
        const res = await attempt(() => api.invite.acceptFriend(info.token, { instanceId: choice || null, server: typed() }));
        lock.forEach((el) => (el.disabled = false));
        if (!res) return m.box.isConnected ? drawList() : undefined;
        if (res.created) state.settings = await api.settings.get();
        await state.refreshInstances().catch(() => null);
        if (res.created) bus.emit('settings', state.settings);
        if (res.added) bus.emit('servers', { instanceId: res.instance.id });
        m.close();
        HS.play(res.instance.id, { server: res.server });
      });
    draw();
  }

  /** „Mam zaproszenie”: paste a link – hammer://join?… or the address of the shop page …/join?… */
  function pasteDialog() {
    const input = h('input.input.code', { placeholder: 'hammer://join?server=… albo https://…/join?server=…', spellcheck: false, autocomplete: 'off', maxLength: 2000, 'aria-label': 'Link z zaproszeniem' });
    const problem = h('div.hint');
    const next = h('button.btn.primary', { type: 'button' }, icon('check'), 'Dalej');
    const m = HS.modal({
      title: 'Mam zaproszenie',
      icon: 'invite',
      body: h(
        'div.form',
        h('p.muted', 'Wklej link, który dostałeś od znajomego albo od właściciela serwera. Launcher pokaże, dokąd prowadzi, i zapyta, do której instancji dodać serwer.'),
        h(
          'div.field',
          h('span', 'Link z zaproszeniem'),
          h(
            'div.code-row',
            input,
            h(
              'button.btn',
              {
                type: 'button',
                title: 'Wklej link ze schowka',
                onclick: async () => {
                  const text = await attempt(() => api.clipboard.read());
                  if (text === undefined) return;
                  if (!text) return void clear(problem, h('span.warn', 'Schowek jest pusty – skopiuj link z wiadomości.'));
                  input.value = text.slice(0, 2000);
                  clear(problem);
                  input.focus();
                },
              },
              icon('paste'),
              'Wklej',
            ),
          ),
          problem,
        ),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), next],
    });
    next.onclick = () =>
      HS.busy(next, async () => {
        clear(problem);
        try {
          const info = await api.invite.read(input.value);
          m.close();
          open(info);
        } catch (err) {
          clear(problem, h('span.warn', err.message));
        }
      });
    input.addEventListener('keydown', (e) => e.key === 'Enter' && next.click());
  }

  /** „Zaproś”: the link for one server of an instance, to copy and send. */
  function createDialog(instance, server) {
    let withPack = true;
    let data = null;
    const body = h('div.form');
    const copy = h('button.btn.primary', { type: 'button', disabled: true }, icon('copy'), 'Kopiuj link');
    const m = HS.modal({ title: `Zaproś na: ${server.name || server.address}`, icon: 'send', body, foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'), copy] });
    copy.onclick = () => data && HS.copyText(data.link, 'Link z zaproszeniem jest w schowku – wyślij go znajomemu.');

    function draw() {
      copy.disabled = !data;
      if (!data) return clear(body, h('div.skeleton', { style: { height: '120px' } }));
      const game = gameLine(data.mc, data.loader === 'vanilla' ? null : data.loader);
      return clear(
        body,
        h('p.muted', `Wyślij ten link znajomemu. Gdy go kliknie, jego Hammer Launcher doda serwer „${data.server.name}” (${data.server.address}) i przygotuje pasującą instancję: ${game}${data.pack?.included ? ` z paczką modów „${data.pack.name}”` : ''}.`),
        h('div.field', h('span', 'Link z zaproszeniem'), h('textarea.input.share-code', { readOnly: true, rows: 3, spellcheck: false, 'aria-label': 'Link z zaproszeniem', onfocus: (e) => e.target.select() }, data.link)),
        data.pack
          ? h(
              'label.cloud-auto',
              HS.toggle(withPack, (v) => {
                withPack = v;
                load();
              }),
              h('div', h('b', `Dołącz paczkę modów „${data.pack.name}”`), h('small', 'Launcher znajomego zainstaluje ją z Modrinth. Wyłącz, jeśli serwer jej nie wymaga.')),
            )
          : null,
        h('p.cloud-note', icon('info'), data.web ? 'Znajomy potrzebuje Hammer Launchera. Jeśli go jeszcze nie ma, link otworzy stronę Hammer Launchera, z której go pobierze.' : 'Znajomy potrzebuje Hammer Launchera – bez niego ten link się nie otworzy. Może go też wkleić w launcherze: Serwery → „Mam zaproszenie”.'),
      );
    }

    async function load() {
      const res = await attempt(() => api.invite.link(instance.id, server.address, { pack: withPack }));
      if (!m.box.isConnected) return;
      if (!res) return void m.close();
      data = res;
      draw();
    }
    draw();
    load();
  }

  /* ── Polecane serwery ── */

  /** The featured list, asked through the launcher (which keeps it for 5 minutes). Never fails: [] means "show nothing". */
  const featuredList = () => api.featured.list().then((list) => (Array.isArray(list) ? list : []), () => []);

  /*
   * Bumps: the servers take turns at the top of the list – every 2 hours the website puts the next one first (main:
   * featured.js). The one on top carries `bumped` and `bumpedUntil`; the order is the website's and stays as it is.
   * „Serwer specjalny” (`special`, a box at a partner in the website's panel) stands above the turns all the time: a
   * golden frame with a light running round it, a crown, embers.
   */
  const BUMP_TITLE = 'Ten serwer jest teraz na górze listy – co 2 godziny na górę trafia kolejny polecany serwer.';
  /** The gold „Podbity” mark beside the name of the server on top. */
  const bumpMark = (s) => (s?.bumped ? h('span.feat-bump', { title: BUMP_TITLE }, icon('arrow-up'), h('span', 'Podbity')) : null);
  const SPECIAL_TITLE = 'Serwer specjalny – partner Hammer Launchera, zawsze na górze listy.';
  const specialMark = (s) => (s?.special ? h('span.feat-bump.feat-crown', { title: SPECIAL_TITLE }, icon('crown'), h('span', 'Serwer specjalny')) : null);
  /** What the golden frame of a special server is made of (views/shop.js fx – the same light as round the best offers). */
  const goldFrame = (s, embers) => (s?.special && HS.shopUi?.fx ? [HS.shopUi.fx.ring(), HS.shopUi.fx.embers(embers, `special-${s.id}`, 90)] : null);
  const look = (s) => `${s.special ? '.special' : ''}${s.bumped ? '.bumped' : ''}`;
  /**
   * Calls again(list) with the list asked anew soon after the turn of the server on top ends (the launcher asks the
   * website again within half a minute of it) – while the page is open. → a function that stops it.
   */
  function afterBump(list, again) {
    const until = Number(list.find((s) => s.bumped)?.bumpedUntil ?? NaN);
    if (!Number.isFinite(until)) return () => {};
    const wait = Math.min(24 * 3600e3, Math.max(5000, until - Date.now() + 32_000));
    const timer = setTimeout(() => featuredList().then(again), wait);
    return () => clearTimeout(timer);
  }

  /** The line under a featured server's name: how many play there right now. */
  function online(s) {
    if (!s) return h('span.feat-status', h('span.spinner'));
    if (!s.online) return h('span.feat-status', h('span.dot.off'), 'offline');
    return h('span.feat-status', { title: `${s.latency} ms` }, h('span.dot.on'), `${players(s)} graczy`);
  }

  /**
   * „Polecane serwery” at the top of the Serwery tab – one short row, however many servers there are: the „Serwer
   * specjalny” in its golden frame on the left, beside it the others a page at a time (the dots turn the pages, so does a
   * swipe) and „Wszystkie”, a window with every one of them. A click on a tile opens the server's own window with its
   * description, tags and address. has(address) says whether the open instance already lists a server; onAdded(list) gets
   * that instance's new list after „Dodaj”. Returns { el, draw, stop } – el stays empty when the shop has no list.
   */
  /**
   * A row of tiles that turns its pages: { track, dots, fits(), fill(tiles), stop() }. As many beside each other as have room
   * (each at least `least` px wide, `most` at once); more than that → one dot per page, the wheel, a finger and ← / → on the
   * dots turn them. every: turns by itself after so many ms – not while the mouse or the keyboard is on it, not when nothing
   * may move.
   */
  const DOTS = 9;
  function pager(name, { least, most, every = 0 }) {
    const track = h('div.feat-track');
    const dots = h('div.feat-dots');
    let page = 0;
    let fits = 3;
    const pages = () => Math.max(1, Math.ceil(track.childElementCount / fits));
    const stepOf = () => track.clientWidth + (parseFloat(getComputedStyle(track).columnGap) || 0);
    function turn(to, smooth = true) {
      page = Math.max(0, Math.min(pages() - 1, to));
      track.scrollTo({ left: page * stepOf(), behavior: smooth ? 'smooth' : 'instant' });
      drawDots();
    }
    /** A dot per page – of many pages the ones around this one; a small dot at an end says that there are more. */
    function drawDots() {
      const n = pages();
      const held = dots.contains(document.activeElement);
      const from = n <= DOTS ? 0 : Math.max(0, Math.min(n - DOTS, page - Math.floor(DOTS / 2)));
      const to = Math.min(n, from + DOTS);
      dots.hidden = n < 2;
      clear(
        dots,
        n < 2
          ? null
          : Array.from({ length: to - from }, (_, k) => {
              const i = from + k;
              const more = (i === from && from > 0) || (i === to - 1 && to < n);
              return h(`button.sb-dot${i === page ? '.on' : ''}${more ? '.more' : ''}`, { type: 'button', 'aria-label': `${name} – strona ${i + 1} z ${n}`, 'aria-current': i === page ? 'true' : null, onclick: () => turn(i) });
            }),
      );
      if (held) dots.children[page - from]?.focus();
    }
    dots.addEventListener('keydown', (e) => ['ArrowLeft', 'ArrowRight'].includes(e.key) && (e.preventDefault(), turn(page + (e.key === 'ArrowRight' ? 1 : -1))));
    track.addEventListener('scroll', HS.debounce(() => {
      const at = Math.round(track.scrollLeft / Math.max(1, stepOf()));
      if (at !== page) ((page = at), drawDots());
    }, 90));
    function measure() {
      const wide = track.clientWidth;
      if (!wide) return;
      const n = Math.max(1, Math.min(most, Math.floor((wide + 10) / (least + 10))));
      // (fewer tiles than have room share it – up to four golden ones fill the whole row)
      track.style.setProperty('--n', String(every ? Math.min(n, Math.max(1, track.childElementCount)) : n));
      if (n === fits) return;
      const first = page * fits; // (the server that stood first stays on the page)
      fits = n;
      turn(Math.floor(first / n), false);
    }
    const watch = new ResizeObserver(measure);
    watch.observe(track);
    const still = () => document.hidden || document.documentElement.classList.contains('fx-hold') || window.matchMedia('(prefers-reduced-motion: reduce)').matches || track.matches(':hover') || [track, dots].some((el) => el.contains(document.activeElement));
    const timer = every ? setInterval(() => pages() > 1 && !still() && turn(page + 1 < pages() ? page + 1 : 0), every) : 0;
    return {
      track,
      dots,
      /** New tiles in the old places: a tile in focus keeps it (its answer may come while the keyboard is on it), the row stays where it is. */
      fill(tiles) {
        const held = track.contains(document.activeElement) ? document.activeElement.closest('[data-server]')?.dataset.server : null;
        const at = track.scrollLeft;
        clear(track, tiles);
        measure();
        track.scrollTo({ left: at, behavior: 'instant' });
        if (held) track.querySelector(`[data-server="${held}"]`)?.focus({ preventScroll: true });
        page = Math.min(page, pages() - 1);
        drawDots();
      },
      stop() {
        clearInterval(timer);
        watch.disconnect();
      },
    };
  }

  function featuredCard({ has, onAdded }) {
    const el = h('div.srv-top');
    let servers = [];
    const status = new Map(); // address → its answer
    const asked = new Set(); // addresses asked already, or waiting for it
    const waiting = [];
    let asking = 0;
    const joining = new Set(); // servers whose „Graj” is working
    let alive = true;
    const opened = new Set(); // the open windows of ours: they follow the answers of the servers too

    /*
     * A hundred servers are never asked at once: a server is asked who plays there when its tile comes into sight (here or in
     * the window with all of them), at most AT_ONCE at a time.
     */
    const AT_ONCE = 8;
    function ask(s) {
      if (!s || asked.has(s.address)) return;
      asked.add(s.address);
      waiting.push(s);
      next();
    }
    function next() {
      while (alive && asking < AT_ONCE && waiting.length) {
        const s = waiting.shift();
        asking++;
        api.server.ping(s.address).then((answer) => answer, () => ({ online: false })).then((answer) => {
          asking--;
          if (!alive) return;
          status.set(s.address, answer);
          repaint(s);
          next();
        });
      }
    }
    const sight = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) (sight.unobserve(e.target), ask(servers.find((s) => s.id === e.target.dataset.server)));
      },
      { rootMargin: '60px 260px' }, // (the next page of the row is asked before it is turned to)
    );
    const seen = (el, s) => {
      if (!asked.has(s.address)) sight.observe(el);
      return el;
    };
    /** The answer of one server: its tiles are drawn anew, wherever they stand – nothing else moves. */
    function repaint(s) {
      for (const old of document.querySelectorAll(`.feat[data-server="${s.id}"]`)) {
        const make = old.closest('.feat-gold') ? special : old.closest('.srv-top, .feat-all') ? tile : null;
        if (!make) continue; // (Graj has tiles of its own)
        const held = old.contains(document.activeElement) ? [...old.querySelectorAll('button')].indexOf(document.activeElement) : null;
        const fresh = make(s);
        old.replaceWith(fresh);
        if (held !== null) (fresh.querySelectorAll('button')[held] ?? fresh).focus({ preventScroll: true });
      }
      for (const paint of opened) paint(s);
    }

    const listedOn = (s) => Boolean(state.instance) && has(s.address);
    function addBtn(s, cls = '') {
      const instance = state.instance;
      const listed = listedOn(s);
      return h(
        `button.btn.sm${cls}`,
        {
          type: 'button',
          disabled: !instance || listed,
          title: listed ? 'Ten serwer jest już na liście tej instancji' : instance ? `Dodaj do listy instancji „${instance.name}”` : 'Najpierw utwórz instancję',
          onclick: (e) => {
            e.stopPropagation();
            HS.busy(e.currentTarget, async () => {
              const list = await attempt(() => api.servers.add(instance.id, { name: s.name, address: s.address }), `Dodano „${s.name}” do listy instancji „${instance.name}”.`);
              if (list) onAdded(list);
            });
          },
        },
        icon(listed ? 'check' : 'plus'),
        h('span', listed ? 'Na liście' : 'Dodaj'),
      );
    }
    // (a tile is drawn anew with its answer: the button of a server being joined stays off across that)
    const playBtn = (s, small = false) =>
      h(
        `button.btn.sm.primary${small ? '.icon' : ''}`,
        {
          type: 'button',
          title: 'Wybierz instancję i wejdź na ten serwer',
          'aria-label': small ? `Graj na: ${s.name}` : null,
          disabled: joining.has(s.id),
          onclick: (e) => {
            e.stopPropagation();
            if (joining.has(s.id)) return;
            joining.add(s.id);
            HS.busy(e.currentTarget, () => fromLink({ featured: s.id })).finally(() => {
              joining.delete(s.id);
              if (alive) draw();
            });
          },
        },
        icon('play'),
        small ? null : 'Graj',
      );
    const chips = (s) => [gameLine(s.mc, s.loader) ? HS.chip(gameLine(s.mc, s.loader), 'accent') : null, s.pack ? HS.chip('paczka modów', null, 'box') : null, s.tags.map((t) => HS.raw(HS.chip(t)))];

    /** The server's own window: everything it says about itself. */
    function details(s) {
      const body = h('div.feat-more');
      const acts = h('div.row', { style: { gap: '8px' } });
      const m = HS.modal({ title: s.name, icon: 'server', body, foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'), acts], onClose: () => opened.delete(paint) });
      const paint = (only) => {
        if (only && only.id !== s.id) return;
        const answer = status.get(s.address);
        clear(
          body,
          h('div.feat-more-head', remotePic(s.icon, 'server', answer?.favicon), h('div.grow', h('div.feat-line', specialMark(s), bumpMark(s), online(answer)), HS.raw(h('button.feat-address', { type: 'button', title: 'Kopiuj adres', onclick: () => HS.copyText(s.address, 'Adres serwera jest w schowku.') }, h('span.ellipsis', s.address), icon('copy'))))),
          s.description ? HS.raw(h('p', s.description)) : null,
          h('div.chip-row', chips(s)),
        );
        clear(acts, addBtn(s), playBtn(s));
      };
      opened.add(paint);
      paint();
      ask(s);
    }
    const open = (s) => ({
      tabIndex: 0,
      title: `Zobacz więcej o serwerze ${s.name}`,
      onclick: () => details(s),
      onkeydown: (e) => {
        if (e.target !== e.currentTarget || !['Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        details(s);
      },
    });
    /** One of the servers that take turns: small – its picture, name and who plays there. */
    const tile = (s) =>
      seen(
        h(
          `div.feat.compact.clickable${look(s)}`,
          { 'data-server': s.id, ...open(s) },
          remotePic(s.icon, 'server', status.get(s.address)?.favicon),
          h('div.grow', h('div.feat-line', HS.raw(h('b.ellipsis', s.name)), bumpMark(s)), online(status.get(s.address))),
          playBtn(s, true),
        ),
        s,
      );
    const special = (s) =>
      seen(
        h(
          `div.feat${look(s)}.clickable`,
          { 'data-server': s.id, ...open(s) },
          goldFrame(s, 12),
          remotePic(s.icon, 'server', status.get(s.address)?.favicon),
          h(
            'div.grow',
            h('div.feat-line', HS.raw(h('b.ellipsis', s.name)), specialMark(s), bumpMark(s)),
            s.description ? HS.raw(h('p', s.description)) : null,
            h('div.feat-acts', online(status.get(s.address)), addBtn(s), playBtn(s)),
          ),
        ),
        s,
      );

    /** Every recommended server at once, with a field to look one up. */
    function everything() {
      let words = '';
      const field = h('input.input', { type: 'search', placeholder: 'Szukaj po nazwie albo tagu…', 'aria-label': 'Szukaj polecanego serwera', spellcheck: false, autocomplete: 'off' });
      const list = h('div.feat-all');
      const m = HS.modal({ title: 'Polecane serwery', icon: 'star', wide: true, body: h('div.form', field, list), foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij')], onClose: () => opened.delete(paint) });
      const paint = (only) => {
        if (only) return; // (one server's answer: its tile here was drawn anew already)
        const find = HS.plain(words);
        const shown = servers.filter((s) => !find || HS.plain(`${s.name} ${s.tags.join(' ')} ${s.address}`).includes(find));
        clear(list, shown.length ? shown.map(tile) : h('p.dim', 'Nie ma takiego serwera na liście polecanych.'));
      };
      field.addEventListener('input', () => ((words = field.value), paint()));
      opened.add(paint);
      paint();
      field.focus();
    }

    /* ── the rows that turn their pages: the others, and the golden ones when there are more than fit ── */
    const row = pager('Polecane serwery', { least: 236, most: 6 });
    const goldRow = pager('Serwery specjalne', { least: 320, most: 4, every: 8000 });

    let parts = null; // the row as it stands: drawn once per list, afterwards only its tiles change
    function draw() {
      const gold = servers.filter((s) => s.special);
      const others = servers.filter((s) => !s.special);
      for (const paint of opened) paint();
      if (!servers.length) return void ((parts = null), clear(el));
      const top = others.find((s) => s.bumped) ?? null;
      if (!parts) {
        parts = { gold: h('div.feat-gold', goldRow.track, goldRow.dots), turns: h('p.feat-turns'), all: h('button.btn.sm', { type: 'button', onclick: everything }) };
        parts.card = h('section.card.featured', h('div.card-head', icon('star'), h('h2', 'Polecane serwery'), h('span.dim.feat-by', `wybiera ${state.info?.config?.name ?? 'Hammer Launcher'}`), parts.turns, h('span.grow'), row.dots, parts.all), row.track);
        clear(el, parts.gold, parts.card);
      }
      parts.gold.hidden = !gold.length;
      parts.card.hidden = !others.length;
      // one golden server stands beside the others; two and more take a row of their own over them
      el.classList.toggle('alone', !gold.length || !others.length);
      el.classList.toggle('many', gold.length > 1);
      goldRow.fill(gold.map(special));
      clear(parts.all, h('span', 'Wszystkie'), ` (${servers.length})`);
      parts.all.hidden = others.length <= 1;
      // the turns at the top, said once above the tiles
      parts.turns.title = 'Serwery na zmianę trafiają na początek – co 2 godziny inny.';
      clear(parts.turns, top && Number.isFinite(top.bumpedUntil) ? [icon('arrow-up'), h('span', h('span', 'Następna zmiana o'), ' ', h('b', fmt.time(top.bumpedUntil)))] : null);
      row.fill(others.map(tile));
      return undefined;
    }

    let unbump = () => {};
    function show(list) {
      if (!alive) return;
      servers = list;
      draw();
      unbump();
      unbump = afterBump(list, show);
    }
    featuredList().then(show);
    return {
      el,
      draw,
      stop: () => {
        alive = false;
        sight.disconnect();
        row.stop();
        goldRow.stop();
        unbump();
      },
    };
  }

  /**
   * The compact list of the home screen: up to three featured servers with who is online and „Graj”. Returns { el, stop }.
   * A „Serwer specjalny” is not on Graj at all – Serwery and the game's own list are its places (the owner, 28 December).
   */
  function featuredStrip() {
    const el = h('div');
    let alive = true;
    let unbump = () => {};
    let redraw = () => {}; // the strip of the latest list (a ping answer may come after the list was asked anew)
    const status = new Map();
    const show = (list) => {
      const others = list.filter((s) => !s.special);
      const servers = others.slice(0, 3);
      if (!alive) return;
      unbump();
      unbump = afterBump(list, show);
      if (!servers.length) return clear(el);
      const item = (s) =>
        h(
          `div.feat.compact${look(s)}`,
          remotePic(s.icon, 'server', status.get(s.address)?.favicon),
          h('div.grow', h('div.feat-line', HS.raw(h('b.ellipsis', { title: s.name }, s.name)), bumpMark(s)), online(status.get(s.address))),
          h('button.btn.sm.primary', { type: 'button', title: `Wybierz instancję i wejdź na ${s.address}`, onclick: (e) => HS.busy(e.currentTarget, () => fromLink({ featured: s.id })) }, icon('play'), 'Graj'),
        );
      const draw = () => {
        clear(
          el,
          h(
            'section.card.featured-strip',
            h('div.card-head', icon('star'), h('h2.grow', 'Polecane serwery'), h('button.btn.sm', { type: 'button', onclick: () => HS.go('servers') }, others.length > 3 ? `Wszystkie (${list.length})` : 'Zobacz w Serwerach', icon('chevron-right'))),
            h('div.feat-strip', servers.map(item)),
          ),
        );
      };
      redraw = draw;
      draw();
      for (const s of servers) {
        if (status.has(s.address)) continue;
        api.server.ping(s.address).then(
          (answer) => alive && (status.set(s.address, answer), redraw()),
          () => alive && (status.set(s.address, { online: false }), redraw()),
        );
      }
      return undefined;
    };
    featuredList().then(show);
    return {
      el,
      stop: () => {
        alive = false;
        unbump();
      },
    };
  }

  HS.inviteUi = { open, fromLink, joinFriend, pasteDialog, createDialog, featuredCard, featuredStrip };
})();
