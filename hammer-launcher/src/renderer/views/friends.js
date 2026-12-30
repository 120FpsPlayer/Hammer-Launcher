'use strict';
/* Znajomi – friends by their Minecraft nickname, on the website (src/main/social.js): who is in the launcher, who is
   in a game and where, invitations both ways, and „Dołącz” to a world a friend opened for friends. Nothing happens
   until the player switches friends on here – from then on the launcher says „jestem w launcherze” every minute
   (invisible: friends see the player offline). */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt, toast } = HS;

  let lastIncoming = null; // the invitations seen last time – a new one gets a toast wherever the player is
  let lastFriends = []; // the friends of the last list – „Znajomy wszedł do gry” joins one of them by a click
  let listOf = null; // the account that list belongs to
  const keep = (friends) => ((lastFriends = friends ?? []), (listOf = state.account?.id ?? null));

  /** Every list the launcher gets (heartbeat or this tab): the badge in the menu and a toast for a new invitation. */
  api.on('friends:update', ({ list, incoming }) => {
    const ids = new Set((list?.incoming ?? []).map((p) => p.mc));
    if (lastIncoming) {
      const fresh = (list?.incoming ?? []).filter((p) => !lastIncoming.has(p.mc));
      if (fresh.length) toast('info', fresh.length === 1 ? `${fresh[0].name || 'Ktoś'} zaprasza Cię do znajomych.` : `Masz ${fmt.count(fresh.length, 'nowe zaproszenie', 'nowe zaproszenia', 'nowych zaproszeń')} do znajomych.`, 7000, { label: 'Zobacz', onClick: () => HS.go('friends') });
    }
    lastIncoming = ids;
    keep(list?.friends);
    state.friendsIncoming = incoming ?? ids.size;
    bus.emit('friends', list);
  });

  // Another account was picked, or the last one signed out: its friends leave Graj, Szukaj and Czat at once – the launcher's
  // heartbeat brings the new account's (and brings nothing at all when nobody is signed in).
  bus.on('accounts', () => {
    if ((state.account?.id ?? null) === listOf) return;
    keep([]);
    lastIncoming = null;
    state.friendsIncoming = 0;
    askedAt = 0;
    bus.emit('friends', null);
  });

  /**
   * The friends list for the places outside this tab (Graj's „Znajomi w grze”, Szukaj): asked for at most once a
   * minute, and only when the player has friends switched on – the launcher's own heartbeat brings it anyway.
   */
  let askedAt = 0;
  async function refresh() {
    if (Date.now() - askedAt < 60_000) return lastFriends;
    askedAt = Date.now();
    const who = state.account?.id;
    try {
      const st = await api.social.status();
      if (!st?.signedIn || !st.friendsOn) return lastFriends;
      const list = await api.social.friends();
      if (state.account?.id !== who) return lastFriends; // (another account was picked while the website answered)
      keep(list?.friends);
      bus.emit('friends', list);
    } catch {
      // (no internet: the list stays as it was)
    }
    return lastFriends;
  }

  /** The list again now – somebody was blocked in Czat. */
  const reload = () => ((askedAt = 0), refresh());

  /** In a game: the version (when the friend's launcher says it) and where – „W grze · Minecraft 1.21.8 · mc.hypixel.net”. */
  function playingLine(f) {
    const version = f.version || f.hosting?.mc || '';
    const where = f.hosting ? `świat dla znajomych${f.hosting.name ? ` „${f.hosting.name}”` : ''}` : f.server ? f.server : f.place === 'world' ? 'świat jednoosobowy' : '';
    return ['W grze', version ? `Minecraft ${version}` : null, where || null].filter(Boolean).join(' · ');
  }
  const STATUS = {
    playing: playingLine,
    online: () => 'W launcherze',
    offline: (f) => (f.seen ? `Offline · w launcherze ${fmt.ago(f.seen)}` : 'Offline'),
  };

  /**
   * „Dołącz do gry”: a world the friend opened for friends goes through the usual invitation window; anything else –
   * a server, a hidden one, a singleplayer world – through the window that picks the instance with the right version.
   */
  function joinGame(f) {
    if (f.hosting) return join(f);
    return HS.inviteUi.joinFriend(f);
  }

  /** A friend's world opened for friends, or the server they play on – the usual invitation window. */
  function join(f) {
    const q = new URLSearchParams();
    if (f.hosting) {
      q.set('server', f.hosting.domain);
      q.set('name', f.hosting.name || `Świat: ${f.name}`);
      if (f.hosting.mc) q.set('mc', f.hosting.mc);
      if (f.hosting.loader) q.set('loader', f.hosting.loader);
    } else {
      q.set('server', f.server);
    }
    return HS.inviteUi.fromLink(`hammer://join?${q}`);
  }

  function friendRow(f, act) {
    const dot = h(`i.fdot.${f.status}`, { title: f.status === 'playing' ? 'W grze' : f.status === 'online' ? 'W launcherze' : 'Offline' });
    const canJoin = f.status === 'playing';
    const joinTitle = f.hosting ? 'Dołącz do świata, który otworzył dla znajomych' : f.server ? `Dołącz do serwera ${f.server}` : 'Wybierz instancję z dobrą wersją i dołącz';
    const more = h('button.btn.ghost.sm.icon', { type: 'button', title: 'Więcej', 'aria-label': 'Więcej' }, icon('ellipsis'));
    more.onclick = () =>
      HS.menu(more, [
        {
          icon: 'trash',
          label: 'Usuń ze znajomych',
          onClick: async () => {
            if (await HS.confirmDialog({ title: `Usunąć ${f.name} ze znajomych?`, text: 'Zniknie z Twojej listy, a Ty z jego. Możesz go potem zaprosić ponownie.', confirm: 'Usuń', danger: true })) act('remove', f.mc);
          },
        },
      ]);
    return h(
      `div.friend.${f.status}`,
      h('div.friend-head', HS.head({ name: f.name }, 38), dot),
      h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', f.name || '?')), h('small.ellipsis', { title: STATUS[f.status](f) }, STATUS[f.status](f))),
      HS.chatUi.enabled() ? h('button.btn.sm.icon.friend-write', { type: 'button', title: 'Napisz wiadomość', 'aria-label': `Napisz do: ${f.name}`, onclick: () => HS.chatUi.openFriend(f.mc) }, icon('chat')) : null,
      h('button.btn.sm.icon.friend-gift', { type: 'button', title: 'Podaruj coś ze Sklepu', 'aria-label': `Podaruj coś: ${f.name}`, onclick: () => HS.giftUi.pick(f) }, icon('gift')),
      canJoin ? h('button.btn.sm.primary.join-game', { type: 'button', title: joinTitle, onclick: (e) => HS.busy(e.currentTarget, () => joinGame(f)) }, icon('play'), 'Dołącz do gry') : null,
      more,
    );
  }

  function render(root) {
    let status = null;
    let list = null;
    let error = null;
    let alive = true;
    const body = h('div');

    async function load(first = false) {
      const who = state.account?.id;
      try {
        status = await api.social.status();
        const got = status.signedIn && status.friendsOn ? await api.social.friends() : null;
        if (state.account?.id !== who) return; // (another account was picked meanwhile – its own question is on its way)
        if (got) list = got;
        if (list?.friends) keep(list.friends); // (Szukaj and the start screen read the same list)
        error = null;
      } catch (err) {
        error = err.message;
      }
      if (alive) draw();
      if (first && status?.friendsOn) setTimeout(() => alive && load(), 100); // (the list again after the heartbeat it caused)
    }

    /** accept / decline / remove / cancel → the list comes back. */
    async function act(action, mc) {
      const res = await attempt(() => api.social.answer(action, mc), action === 'accept' ? 'Jesteście teraz znajomymi.' : null);
      if (res) {
        list = res;
        draw();
      }
    }

    /** „Dodaj znajomego” is made once: the list comes anew every minute, and what is typed must not go with the old one. */
    let formInput = null;
    let formCard = null;
    function inviteForm() {
      if (formCard) return formCard;
      const input = (formInput = h('input.input', { placeholder: 'Nick Minecraft znajomego', maxLength: 16, spellcheck: false, autocomplete: 'off', 'aria-label': 'Nick Minecraft znajomego' }));
      const send = h('button.btn.primary', { type: 'submit' }, icon('user-plus'), 'Zaproś');
      const form = h(
        'form.friend-add',
        {
          onsubmit: async (e) => {
            e.preventDefault();
            const name = input.value.trim();
            if (!name) return input.focus();
            const res = await HS.busy(send, () => attempt(() => api.social.invite(name)));
            if (!res) return;
            toast('ok', res.state === 'friends' ? `${res.name} też Cię zaprosił – jesteście znajomymi.` : res.state === 'already' ? `${res.name} jest już Twoim znajomym.` : `Wysłano zaproszenie do ${res.name}. Zobaczy je w swoim launcherze.`);
            input.value = '';
            if (res.list) list = res.list;
            draw();
          },
        },
        input,
        send,
      );
      return (formCard = h('section.card', h('div.card-head', icon('user-plus'), h('h2.grow', 'Dodaj znajomego')), form, h('p.hint', 'Znajomy musi choć raz zalogować się w Hammer Launcherze i włączyć znajomych. Wpisz jego nick dokładnie tak, jak w Minecrafcie.')));
    }

    function pending() {
      const inc = list.incoming;
      const out = list.outgoing;
      if (!inc.length && !out.length) return null;
      return h(
        'section.card',
        inc.length
          ? [
              h('div.card-head', icon('invite'), h('h2.grow', 'Zaproszenia do znajomych'), HS.chip(String(inc.length), 'accent')),
              inc.map((p) =>
                h(
                  'div.friend',
                  h('div.friend-head', HS.head({ name: p.name }, 38)),
                  h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', p.name || '?')), h('small', p.at ? `zaprasza Cię ${fmt.ago(p.at)}` : 'zaprasza Cię do znajomych')),
                  h('button.btn.sm.primary', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => act('accept', p.mc)) }, icon('check'), 'Akceptuj'),
                  h('button.btn.sm.ghost', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => act('decline', p.mc)) }, 'Odrzuć'),
                ),
              ),
            ]
          : null,
        out.length
          ? [
              h('div.card-head', { style: inc.length ? { marginTop: '14px' } : null }, icon('send'), h('h2.grow', 'Wysłane zaproszenia')),
              out.map((p) =>
                h(
                  'div.friend',
                  h('div.friend-head', HS.head({ name: p.name }, 38)),
                  h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', p.name || '?')), h('small', 'czeka na odpowiedź')),
                  h('button.btn.sm.ghost', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => act('cancel', p.mc)) }, 'Anuluj'),
                ),
              ),
            ]
          : null,
      );
    }

    function friendsCard() {
      const online = list.friends.filter((f) => f.status !== 'offline').length;
      return h(
        'section.card',
        h('div.card-head', icon('users'), h('h2.grow', 'Twoi znajomi'), list.friends.length ? h('span.dim', `${online} z ${list.friends.length} online`) : null, h('button.btn.ghost.sm.icon', { type: 'button', title: 'Odśwież', 'aria-label': 'Odśwież', onclick: (e) => HS.busy(e.currentTarget, () => load()) }, icon('refresh'))),
        list.friends.length ? h('div.friends', list.friends.map((f) => friendRow(f, act))) : HS.empty('users', 'Nie masz jeszcze znajomych', 'Zaproś kogoś po nicku Minecraft – pole jest obok. Gdy przyjmie zaproszenie, zobaczysz tu, czy gra – i dołączysz do niego jednym kliknięciem.'),
      );
    }

    function privacyCard() {
      const row = (title, text, ctl) => h('div.set-row', h('div.txt', h('b', title), h('small', text)), h('div.ctl', ctl));
      const set = async (patch) => {
        const res = await attempt(() => api.social.privacy(patch));
        if (!res) return false;
        Object.assign(status, res);
        says.textContent = seen();
        return true;
      };
      const seen = () => (status.visible ? 'widoczny' : 'niewidoczny');
      const says = h('span.dim', seen()); // the line on the folded card
      // folded to one line that says who sees you – four switches are set once and left alone
      const box = h(
        'details.card.privacy',
        { open: HS.remember('friends.privacy') === true, ontoggle: () => HS.remember('friends.privacy', box.open) },
        h('summary.card-head', icon('eye'), h('h2.grow', 'Prywatność'), says, icon('chevron-down', 'fold')),
        row('Widoczny dla znajomych', 'Wyłącz, a znajomi zobaczą Cię jako offline. Zespół Hammer Launchera dalej widzi, kto jest online.', HS.saved(HS.toggle(status.visible), (v) => set({ visible: v }))),
        row('Pokazuj serwer, na którym grasz', 'Znajomi zobaczą adres serwera i dołączą jednym kliknięciem. Wyłączone: widzą tylko „W grze” i wersję Minecrafta.', HS.saved(HS.toggle(status.shareServer), (v) => set({ shareServer: v }))),
        row('Czat ze znajomymi', 'Piszą do Ciebie tylko znajomi i osoby z Twoich grup. Wyłączone: nikt do Ciebie nie napisze.', HS.toggle(HS.chatUi.enabled(), (v) => attempt(() => api.chat.setOn(v)).then(draw))),
        // „Znajomy wszedł do gry” – the same switch as in Ustawienia → Dźwięk i powiadomienia
        row('Powiadamiaj, gdy znajomy zacznie grać', 'Okienko w rogu ekranu – także nad inną grą na pełnym ekranie (np. CS). Kliknij je, żeby dołączyć. Najwyżej raz na kilka minut o tej samej osobie.', HS.saved(HS.toggle(state.settings.friendNotify !== false), (v) => attempt(() => state.setSettings({ friendNotify: v })))),
      );
      return box;
    }

    function intro() {
      const point = (ic, title, text) => h('div.why-item', h('span.why-icon', icon(ic)), h('div', h('b', title), h('p', text)));
      const on = h('button.btn.primary', { type: 'button' }, icon('users'), 'Włącz znajomych');
      on.onclick = () =>
        HS.busy(on, async () => {
          const res = await attempt(() => api.social.enableFriends());
          if (res) load();
        });
      return h(
        'section.card',
        h('div.why', point('users', 'Znajomi po nicku Minecraft', 'Zaproś kogoś, a gdy przyjmie zaproszenie, zobaczysz, czy jest w launcherze albo w grze.'), point('play', 'Dołączanie jednym kliknięciem', 'Gdy znajomy gra, kliknij „Dołącz do gry” – launcher pokaże, na jakim serwerze i wersji gra, i dobierze instancję.'), point('eye', 'Ty decydujesz, co widać', 'Launcher co minutę mówi stronie Hammer Launchera, że jesteś online. Możesz być niewidoczny albo ukryć serwer.')),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: '12px' } }, on),
      );
    }

    function draw() {
      if (!status && !error) return clear(body, h('div.skeleton', { style: { height: '120px' } }));
      if (error && !list) return clear(body, h('div.card', HS.empty('warning', 'Nie udało się wczytać znajomych', error, h('button.btn', { type: 'button', onclick: () => load() }, icon('refresh'), 'Spróbuj ponownie'))));
      if (!status.signedIn) return clear(body, h('div.card', HS.empty('user', 'Zaloguj się, żeby mieć znajomych', 'Znajomi działają z Twoim kontem Minecraft – zaloguj się kontem Microsoft.', h('button.btn.primary', { type: 'button', onclick: () => HS.login() }, icon('microsoft'), 'Zaloguj się'))));
      if (!status.friendsOn) return clear(body, intro());
      if (!list) return clear(body, h('div.skeleton', { style: { height: '120px' } }));
      const form = inviteForm();
      const cards = h('div.grid-friends', h('div.col', friendsCard()), h('div.col'));
      const side = [form, pending(), privacyCard()];
      HS.keepTyping(formInput, () => (clear(body, cards), HS.append(cards.lastChild, side)));
      return undefined;
    }

    clear(root, h('div.page', HS.pageHead({ icon: 'users', title: 'Znajomi', text: 'Zobacz, kto z Twoich znajomych gra, i dołącz do niego jednym kliknięciem.' }), body));
    draw();
    load(true);
    const offs = [
      bus.on('friends', (fresh) => {
        if (!fresh || !status?.friendsOn) return;
        list = fresh;
        HS.afterPress(() => alive && draw()); // (not between the press and the release of „Dołącz do gry” – the click would be lost)
      }),
      bus.on('accounts', () => {
        list = null;
        load();
      }),
    ];
    return () => {
      alive = false;
      offs.forEach((f) => f());
    };
  }

  /**
   * A click on „… gra teraz” (the note in the corner, or the toast): the invitation window for where that friend plays –
   * or Znajomi, when they are not somewhere one can join (any more).
   */
  function joinByMc(mc) {
    const f = mc ? lastFriends.find((x) => x.mc === mc) : null;
    if (f && f.status === 'playing') return joinGame(f);
    HS.go('friends');
  }

  HS.friendsUi = {
    join,
    joinGame,
    joinByMc,
    refresh,
    reload,
    /** The friends of the last list the launcher got (Szukaj and the start screen show them without asking again). */
    known: () => lastFriends,
    /** „W grze · Minecraft 1.21.8 · mc.hypixel.net” / „W launcherze” / „Offline · …” */
    statusLine: (f) => (STATUS[f.status] ?? STATUS.offline)(f),
  };
  HS.views.friends = { title: 'Znajomi', icon: 'users', render };
})();
