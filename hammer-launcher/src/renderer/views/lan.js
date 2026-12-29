'use strict';
/* Graj ze znajomymi – a singleplayer world opened to friends without a server, through the e4mc mod (src/main/lan.js):
   the button next to GRAJ and in an instance's menu, the short guide that gets the instance ready, and – once e4mc
   has given the world its address – the card „Twój świat jest otwarty dla znajomych” with the invitation link.
   The launcher reads the address from the game's output; the state comes as 'lan:state' and is asked for once at
   the start (a window opened while the world is already open shows it too). */

(() => {
  const { api, h, clear, icon, LOADERS, bus, state, attempt } = HS;

  let current = null; // { domain, instanceId, mc, loader, since, name, link, web } – the world open right now, else null

  const gameLine = (mc, loader) => [mc ? `Minecraft ${mc}` : null, loader && loader !== 'vanilla' ? (LOADERS[loader]?.name ?? loader) : null].filter(Boolean).join(' · ');
  const copyLink = (s) => HS.copyText(s.link ?? s.domain, s.link ? 'Link zaproszenia skopiowany – wyślij go znajomym.' : 'Adres świata skopiowany.');
  const copyAddress = (s) => HS.copyText(s.domain, 'Adres świata skopiowany.');

  /** A new state from the launcher. `fresh`: it has just happened – a new address gets its toast (with the link at hand). */
  function take(next, { fresh = false } = {}) {
    const was = current;
    current = next?.domain ? next : null;
    bus.emit('lan', current);
    if (fresh && current && current.domain !== was?.domain) {
      const s = current;
      HS.toast('ok', `Twój świat jest otwarty dla znajomych: ${s.domain}`, 12000, { label: 'Kopiuj link zaproszenia', onClick: () => copyLink(s) });
    }
  }
  api.on('lan:state', (s) => take(s, { fresh: true }));
  Promise.resolve(api.lan?.current())
    .then((s) => take(s))
    .catch(() => null);

  /** „Graj ze znajomymi” next to GRAJ on the start screen. */
  function button(i) {
    const open_ = current?.instanceId === i.id;
    return h(
      `button.lan-btn${open_ ? '.on' : ''}`,
      { type: 'button', title: open_ ? `Świat jest otwarty: ${current.domain}` : 'Otwórz swój świat dla znajomych – bez serwera', onclick: () => open(i) },
      icon('users'),
      h('span', open_ ? 'Świat otwarty' : 'Graj ze znajomymi'),
    );
  }

  /** The address and the two copy buttons – on the start screen, and `compact` in the guide (which says the rest itself). */
  function openWorld(s, { compact = false } = {}) {
    const instance = state.instances.find((x) => x.id === s.instanceId);
    const game = gameLine(s.mc, s.loader);
    return h(
      `section.card.update-card.lan-card${compact ? '.compact' : ''}`,
      h(
        'div.update-top',
        h('div.why-icon.ok', icon('users')),
        h('div.grow', h('b', 'Twój świat jest otwarty dla znajomych'), compact ? null : h('small.ellipsis', instance ? HS.raw(h('span', instance.name)) : null, instance && game ? ' · ' : null, game || null)),
        h(
          'div.update-acts',
          h('button.btn.primary.sm', { type: 'button', onclick: () => copyLink(s) }, icon('link'), 'Kopiuj link zaproszenia'),
          h('button.btn.sm', { type: 'button', onclick: () => copyAddress(s) }, icon('copy'), 'Kopiuj adres'),
        ),
      ),
      h('div.lan-address', HS.raw(h('code', { title: 'Adres świata – znajomi mogą go też wpisać w grze: Tryb wieloosobowy → Dodaj serwer' }, s.domain))),
      compact ? null : h('p.hint', 'Znajomi potrzebują tej samej wersji Minecrafta, a do świata z modami – tych samych modów co Ty. Link zaproszenia sam przygotuje im pasującą instancję w Hammer Launcherze. Świat jest otwarty, dopóki w nim grasz.'),
    );
  }

  /** The card on the start screen: { el, stop } – empty while no world is open. */
  function homeCard() {
    const el = h('div');
    const draw = () => (current ? clear(el, openWorld(current)) : clear(el));
    draw();
    const offs = [bus.calm('lan', draw), bus.calm('instances', draw)];
    return { el, stop: () => offs.forEach((f) => f()) };
  }

  /**
   * The guide: checks e4mc for the instance (lan.status – nothing changes yet), says what the launcher would add, and
   * „Uruchom grę” puts e4mc and what it needs in (lan.prepare) and starts the game. The steps in the game follow.
   */
  function open(i) {
    const body = h('div.form');
    const bar = HS.taskBar('lan');
    const go = h('button.btn.primary', { type: 'button', disabled: true }, icon('play'), 'Uruchom grę');
    const close = h('button.btn.ghost', { type: 'button' }, 'Zamknij');
    let info = null; // lan.status(): { supported, reason, installed, ready, adds, offline }
    let failed = false;
    const m = HS.modal({ title: 'Graj ze znajomymi', icon: 'users', body, foot: [close, go], onClose: () => (bar.stop(), off()) });
    close.onclick = () => m.close();

    const step = (n, ...text) => h('li', h('span.n', String(n)), h('span', ...text));

    function statusLine() {
      if (failed) return h('div.cloud-note.warn', icon('warning'), h('span', 'Nie udało się sprawdzić e4mc na Modrinth. Sprawdź połączenie z internetem i spróbuj ponownie.'));
      if (!info) return h('div.lan-check', h('span.spinner'), h('span', 'Sprawdzam, czy e4mc pasuje do tej instancji…'));
      if (!info.supported) return h('div.cloud-note.warn', icon('warning'), h('span', info.reason));
      if (info.ready) return h('div.lan-check.ok', icon('check-circle'), h('span', 'e4mc jest już w tej instancji – możesz grać.'));
      return h('div.lan-check', icon('download'), h('span', 'Launcher doda z Modrinth:'), h('span.chip-row', info.adds.map((n) => HS.raw(HS.chip(n, null, 'puzzle')))));
    }

    function draw() {
      const run = state.running.get(i.id);
      const playing = run === 'running' || run === 'starting';
      const usable = Boolean(info?.supported);
      clear(
        body,
        h('div.invite-head', HS.tile(i, 44), h('div.grow', HS.raw(h('b.ellipsis', i.name)), h('div.chip-row', HS.chip(gameLine(i.mcVersion, i.loader) || `Minecraft ${i.mcVersion}`, 'accent', 'cube')))),
        h('p.muted', 'Twój świat z gry jednoosobowej otworzy się dla znajomych przez darmowy mod e4mc – bez serwera i bez ustawiania routera. Znajomi dołączają z dowolnego miejsca, dopóki grasz.'),
        current?.instanceId === i.id ? openWorld(current, { compact: true }) : null,
        statusLine(),
        bar.el,
        usable
          ? h(
              'ol.lan-steps',
              step(1, playing ? 'Gra już działa – przejdź do niej.' : 'Uruchom grę przyciskiem poniżej.'),
              step(2, 'Wejdź do swojego świata (Tryb jednoosobowy).'),
              step(3, 'Naciśnij Esc i wybierz „Otwórz w sieci LAN”.'),
              step(4, 'Kliknij „Uruchom świat w sieci LAN”.'),
              step(5, 'Launcher pokaże adres świata i link zaproszenia – wyślij go znajomym.'),
            )
          : null,
        usable ? h('div.cloud-note', icon('info'), h('span', 'Znajomi potrzebują tej samej wersji Minecrafta, a do świata z modami – tych samych modów co Ty. Najprościej wysłać im link zaproszenia: ich Hammer Launcher sam przygotuje pasującą instancję.')) : null,
        playing && info && !info.ready && usable ? h('p.hint', 'Zamknij grę, a launcher doda e4mc – mod wczyta się przy następnym uruchomieniu.') : null,
      );
      if (failed) clear(go, icon('refresh'), 'Spróbuj ponownie');
      else clear(go, icon('play'), playing ? 'Gra działa' : info && !info.ready && info.supported ? 'Przygotuj i uruchom grę' : 'Uruchom grę');
      go.disabled = !failed && (!usable || playing || Boolean(i.pending) || run === 'preparing');
      go.hidden = Boolean(info && !info.supported);
    }

    async function check() {
      failed = false;
      info = null;
      draw();
      try {
        info = await api.lan.status(i.id);
      } catch (err) {
        failed = true;
        HS.toast('err', err?.message ?? String(err), 6500);
      }
      if (m.box.isConnected) draw();
    }

    go.onclick = () => {
      if (failed) return void check();
      HS.busy(go, async () => {
        close.disabled = true;
        const res = await attempt(() => api.lan.prepare(i.id));
        close.disabled = false;
        if (!res) return;
        for (const w of res.warnings ?? []) HS.toast('warning', w, 8000);
        if (res.installed?.length || res.enabled?.length) HS.toast('ok', 'e4mc jest gotowy – uruchamiam grę.');
        m.close();
        HS.play(i.id);
      });
    };

    const off = (() => {
      const offs = [bus.calm('game', () => m.box.isConnected && draw()), bus.calm('lan', () => m.box.isConnected && draw())];
      return () => offs.forEach((f) => f());
    })();
    check();
    return m;
  }

  HS.lanUi = { open, button, homeCard, current: () => current };
})();
