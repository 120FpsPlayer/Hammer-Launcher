'use strict';
/* Czat – messages between friends and in groups (src/main/chat.js ↔ the website). On the left the conversations, on the
   right the open one; a friend without a conversation gets one with the first message. A new message is told by a toast
   wherever the player is, and by the number beside „Czat” in the menu. What anybody wrote is only ever shown as text. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt, toast } = HS;
  const raw = (node) => HS.raw(node);

  let S = null; // the last state of src/main/chat.js: { on, status, me, rooms, people, blocks, ban, typing, limits, unread }
  const store = new Map(); // room → { list: [messages], more, loaded, loading }
  const sending = new Map(); // "room or @friend" → [{ nonce, text, join, at, failed }]
  const drafts = new Map(); // the same key → what was typed and not sent
  let open = null; // { room } | { to } – the conversation on the right; stays while the player is on another page
  let shown = false; // the page is on the screen

  const GROUP_ICONS = ['users', 'hammer', 'crown', 'star', 'fire', 'gamepad', 'heart', 'bolt', 'rocket', 'skull', 'music', 'cube'];
  const REASONS = [['obraza', 'Obraża albo grozi'], ['oszustwo', 'Oszustwo albo podejrzany link'], ['spam', 'Spam'], ['inne', 'Coś innego']];
  const EMOJI = [...'😂😄😉😍😎🤔😅😭😡😱🥳😴👍👎👋🙏💪🔥❤💛💎⭐🎉✅❌👀💀🎮⚔🏹🔨🏆'];

  const roomOf = (id) => S?.rooms.find((r) => r.id === id) ?? null;
  const nameOf = (mc) => S?.people[mc] || HS.friendsUi.known().find((f) => f.mc === mc)?.name || '?';
  const friendOf = (mc) => HS.friendsUi.known().find((f) => f.mc === mc) ?? null;
  const otherOf = (r) => r.members.find((m) => m !== S.me) ?? S.me;
  const titleOf = (r) => (r.kind === 'group' ? r.name : nameOf(otherOf(r)));
  const dmWith = (mc) => S?.rooms.find((r) => r.kind === 'dm' && r.members.includes(mc)) ?? null;
  /** The open conversation as { key, room | null, to | null }. A friend's becomes a room with the first message. */
  function current() {
    if (!open) return null;
    if (open.to) {
      const known = dmWith(open.to);
      if (known) open = { room: known.id };
    }
    if (open.room) return roomOf(open.room) ? { key: open.room, room: roomOf(open.room), to: null } : null;
    return { key: `@${open.to}`, room: null, to: open.to };
  }

  /* ── what comes from the launcher ── */
  api.on('chat:update', (p) => {
    if (!p) return;
    if (p.stale === true) store.clear();
    else for (const id of p.stale ?? []) store.delete(id);
    S = p;
    for (const [id, list] of Object.entries(p.fresh ?? {})) merge(id, list);
    for (const id of [...store.keys()]) if (!roomOf(id)) store.delete(id);
    bus.emit('chat', p);
  });
  /** New and changed messages into what the window holds of a conversation (nothing yet: it asks when it is opened). */
  function merge(id, list) {
    const s = store.get(id);
    if (!s?.loaded) return;
    for (const m of list) {
      const at = s.list.findIndex((x) => x.id === m.id);
      if (at >= 0) s.list[at] = m;
      else if (!s.list.length || m.id > s.list[0].id || !s.more) s.list.push(m);
    }
    s.list.sort((a, b) => a.id - b.id);
    const mine = new Set(list.map((m) => m.nonce).filter(Boolean));
    if (mine.size) for (const [key, q] of sending) sending.set(key, q.filter((x) => !mine.has(x.nonce)));
  }
  async function load(id) {
    const s = store.get(id) ?? { list: [], more: false, loaded: false, loading: false };
    store.set(id, s);
    if (s.loading) return;
    s.loading = true;
    try {
      const res = await api.chat.room(id, s.loaded ? (s.list[0]?.id ?? 0) : 0);
      const known = new Set(s.list.map((m) => m.id));
      s.list = [...res.messages.filter((m) => !known.has(m.id)), ...s.list].sort((a, b) => a.id - b.id);
      s.more = res.more;
      s.loaded = true;
      s.error = null;
      if (S) Object.assign(S.people, res.people);
    } catch (err) {
      s.error = err.message;
    }
    s.loading = false;
  }

  const beep = () => {
    if (state.settings.soundMuted === true) return;
    try {
      const chime = new Audio('assets/audio/notify.ogg');
      chime.volume = 0.35;
      chime.play()?.catch?.(() => {});
    } catch {
      // no sound here
    }
  };
  // In front of the launcher: a toast with „Odpisz” (behind it main.js shows the note above other windows).
  api.on('chat:toast', (n) => {
    if (!n?.room || (shown && open?.room === n.room)) return;
    const said = n.join ? h('span', 'Zaprasza Cię do gry.') : state.settings.chatPreview !== false && n.text ? raw(h('span.chat-toast-text', n.text)) : h('span', 'Nowa wiadomość na czacie.');
    toast('chat', h('div.chat-toast', raw(h('b', n.group ? `${n.from} · ${n.group}` : n.from)), said), 7000, { label: n.join ? 'Zobacz' : 'Odpisz', onClick: () => openRoom(n.room) });
    beep();
  });
  api.on('chat:open', ({ room } = {}) => openRoom(room));

  function openRoom(id) {
    open = id ? { room: id } : open;
    HS.go('chat');
  }
  /** „Napisz” beside a friend. */
  function openFriend(mc) {
    open = { to: mc };
    HS.go('chat');
  }

  /* ── words ── */
  function sysText(m) {
    const by = nameOf(m.by);
    const who = m.sys.who ? nameOf(m.sys.who) : '';
    return {
      create: () => `${by} zakłada grupę „${m.sys.name}”`, name: () => `${by} zmienia nazwę grupy na „${m.sys.name}”`, add: () => `${by} dodaje ${who} do grupy`,
      kick: () => `${by} usuwa ${who} z grupy`, leave: () => `${by} wychodzi z grupy`, owner: () => `Grupę prowadzi teraz ${who}`,
    }[m.sys.kind]();
  }
  /** The line under a name in the list: what was said last. */
  function lastLine(r) {
    const m = r.last;
    if (!m) return h('span', r.kind === 'group' ? 'Nowa grupa' : 'Brak wiadomości');
    if (m.sys) return h('span', sysText(m));
    if (m.deleted) return h('span', 'Wiadomość usunięta');
    if (m.blocked) return h('span', 'Wiadomość od zablokowanej osoby');
    const who = m.by === S.me ? h('span', 'Ty: ') : r.kind === 'group' ? raw(h('span', `${nameOf(m.by)}: `)) : null;
    return h('span', who, m.join ? h('span', 'Zaproszenie do gry') : raw(h('span', m.text.replace(/\s+/g, ' '))));
  }
  const DAY = 86_400_000;
  const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
  const dayName = (t) => {
    const d = Math.round((midnight(Date.now()) - midnight(t)) / DAY);
    return d <= 0 ? 'Dzisiaj' : d === 1 ? 'Wczoraj' : fmt.day(t);
  };
  const shortTime = (t) => (midnight(t) === midnight(Date.now()) ? raw(h('time', fmt.time(t))) : h('time', Date.now() - t < 2 * DAY && dayName(t) === 'Wczoraj' ? 'wczoraj' : raw(h('span', new Date(t).toLocaleDateString(HS.locale(), { day: 'numeric', month: 'short' })))));
  const people = (n) => fmt.count(n, 'osoba', 'osoby', 'osób');

  /** The text with its https links to click – everything else stays text. */
  function linked(text) {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(/https:\/\/[^\s<>"„”]+/g)) {
      const url = m[0].replace(/[.,!?;:)\]]+$/, '');
      out.push(text.slice(at, m.index), h('a.chat-link', { href: '#', title: url, onclick: (e) => (e.preventDefault(), openLink(url)) }, url));
      at = m.index + url.length;
    }
    out.push(text.slice(at));
    return raw(h('div.chat-words', out));
  }
  async function openLink(url) {
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      return;
    }
    const ours = host === 'hammerclient.com';
    if (ours || (await HS.confirmDialog({ title: 'Otworzyć ten link?', text: raw(h('span.chat-link-ask', url)), confirm: 'Otwórz' }))) attempt(() => api.app.openExternal(url));
  }

  const head = (mc, size) => {
    const f = friendOf(mc);
    return h('div.friend-head', HS.head({ name: nameOf(mc) }, size), f ? h(`i.fdot.${f.status}`) : null);
  };
  const face = (r, size = 40) => (r.kind === 'group' ? h('span.chat-gicon', { style: { '--s': `${size}px` } }, icon(r.icon)) : head(otherOf(r), size));

  /* ── sending ── */
  const newNonce = () => `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  async function send(target, text, join = null, again = null) {
    const item = again ?? { nonce: newNonce(), text, join, at: Date.now(), failed: null };
    item.failed = null;
    const q = (sending.get(target.key) ?? []).filter((x) => x !== item);
    sending.set(target.key, [...q, item]);
    bus.emit('chat', S);
    try {
      const res = await api.chat.send({ ...(target.room ? { room: target.room.id } : { to: target.to }), text: item.text, join: item.join, nonce: item.nonce });
      sending.set(target.key, (sending.get(target.key) ?? []).filter((x) => x.nonce !== item.nonce));
      if (res.message && res.room) merge(res.room.id, [res.message]);
    } catch (err) {
      item.failed = err.message;
    }
    bus.emit('chat', S);
  }

  /* ── the page ── */
  function render(root) {
    let alive = true;
    let status = null; // social.status(): signed in? friends on?
    let query = '';
    let atEnd = true; // the player looks at the newest message
    let drawnKey = null;
    let typingSent = 0;
    const page = h('div.page.chat-page');
    clear(root, page);
    shown = true;

    const act = async (action, input, okText) => attempt(() => api.chat.act(action, input), okText);
    const pick = (next) => {
      open = next;
      drawnKey = null;
      draw();
    };

    /* the conversations on the left */
    const listBox = h('div.chat-rooms', { role: 'list' });
    const search = h('input.input', { type: 'search', placeholder: 'Szukaj rozmowy', 'aria-label': 'Szukaj rozmowy albo znajomego', spellcheck: false, oninput: () => ((query = search.value.trim()), drawList()) });
    function drawList() {
      const cur = current();
      const q = HS.plain(query);
      const fits = (name) => !q || HS.plain(name).includes(q);
      const rooms = S.rooms.filter((r) => fits(titleOf(r)));
      const alone = HS.friendsUi.known().filter((f) => !dmWith(f.mc) && fits(f.name));
      const row = (r) =>
        h(
          `button.chat-room${cur?.room?.id === r.id ? '.on' : ''}${r.unread ? '.new' : ''}`,
          { type: 'button', role: 'listitem', dataset: { room: r.id }, 'aria-current': cur?.room?.id === r.id ? 'true' : null, onclick: () => pick({ room: r.id }) },
          face(r),
          h('span.chat-room-txt', raw(h('b.ellipsis', titleOf(r))), h('small.ellipsis', lastLine(r))),
          h('span.chat-room-side', r.last ? shortTime(r.last.at) : null, r.unread ? h(`span.nav-badge${r.muted ? '.quiet' : ''}`, { title: 'Nieprzeczytane wiadomości' }, r.unread > 99 ? '99+' : String(r.unread)) : r.muted ? icon('bell-off') : null),
        );
      clear(
        listBox,
        rooms.map(row),
        alone.length ? h('div.chat-sep', 'Napisz do znajomego') : null,
        alone.map((f) =>
          h(
            `button.chat-room${cur?.to === f.mc ? '.on' : ''}`,
            { type: 'button', role: 'listitem', dataset: { to: f.mc }, onclick: () => pick({ to: f.mc }) },
            head(f.mc, 40),
            h('span.chat-room-txt', raw(h('b.ellipsis', f.name)), h('small.ellipsis', HS.friendsUi.statusLine(f))),
          ),
        ),
        !rooms.length && !alone.length ? h('p.hint', query ? 'Nic nie pasuje.' : 'Dodaj znajomych, żeby z nimi pisać.') : null,
      );
    }

    /* the open one on the right */
    const main = h('section.chat-main');
    const flow = h('div.chat-flow', { tabindex: 0, role: 'log', 'aria-label': 'Wiadomości' });
    const typingLine = h('div.chat-typing', { 'aria-live': 'polite' });
    const down = h('button.btn.sm.chat-down', { type: 'button', hidden: true, onclick: () => toEnd() }, icon('arrow-down'), 'Nowe wiadomości');
    const toEnd = () => {
      flow.scrollTop = flow.scrollHeight;
      atEnd = true;
      down.hidden = true;
    };
    flow.addEventListener('scroll', async () => {
      atEnd = flow.scrollHeight - flow.scrollTop - flow.clientHeight < 40;
      if (atEnd) {
        down.hidden = true;
        read();
      }
      const cur = current();
      const s = cur?.room && store.get(cur.room.id);
      if (flow.scrollTop < 80 && s?.loaded && s.more && !s.loading) {
        const from = flow.scrollHeight - flow.scrollTop;
        await load(cur.room.id);
        if (!alive || current()?.key !== cur.key) return;
        drawFlow();
        flow.scrollTop = flow.scrollHeight - from; // the player stays where they were
      }
    });

    /** What is on the screen in front of the player is read – here, and in the game of the same account. */
    const read = HS.debounce(() => {
      const cur = current();
      if (!alive || !cur?.room?.unread || !cur.room.last || !atEnd || !document.hasFocus() || !store.get(cur.room.id)?.loaded) return;
      api.chat.act('read', { room: cur.room.id, upTo: cur.room.last.id }).catch(() => {});
    }, 250);

    function messageMenu(anchor, m) {
      const mine = m.by === S.me;
      const cur = current();
      HS.menu(anchor, [
        ...(m.text ? [{ icon: 'copy', label: 'Kopiuj tekst', onClick: () => HS.copyText(m.text) }] : []),
        ...(mine
          ? [{ icon: 'trash', label: 'Usuń u wszystkich', onClick: () => act('delete', { room: cur.room.id, id: m.id }) }]
          : [
              { icon: 'flag', label: 'Zgłoś wiadomość', onClick: () => reportDialog(cur.room, m) },
              ...(cur.room.kind === 'group' ? [{ icon: 'ban', label: 'Zablokuj tę osobę', onClick: () => block(m.by) }] : []),
            ]),
      ]);
    }
    function joinCard(m) {
      const j = m.join;
      const mine = m.by === S.me || !m.by;
      return h(
        'div.chat-join',
        h('span.chat-join-ic', icon(j.world ? 'globe' : 'gamepad')),
        h('div.grow', { style: { minWidth: 0 } }, h('small', mine ? 'Twoje zaproszenie do gry' : 'Zaproszenie do gry'), raw(h('b.ellipsis', { title: j.server }, j.name || j.server)), j.version ? h('small', `Minecraft ${j.version}`) : null),
        mine ? null : h('button.btn.sm.primary', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => HS.friendsUi.join({ name: nameOf(m.by), hosting: { domain: j.server, name: j.name || j.server, mc: j.version, loader: j.loader } })) }, icon('play'), 'Dołącz'),
      );
    }
    /** One message; `head`: the first of a row by the same person – with the face, the name and the time. */
    function bubble(r, m, first) {
      if (m.sys) return h('div.chat-sys', sysText(m));
      const mine = m.by === S.me || Boolean(m.sending);
      const more = m.sending || m.deleted || m.blocked ? null : h('button.chat-more', { type: 'button', title: 'Więcej', 'aria-label': 'Więcej', onclick: (e) => messageMenu(e.currentTarget, m) }, icon('ellipsis'));
      const said = m.deleted ? h('div.chat-words.gone', 'Wiadomość usunięta') : m.blocked ? h('div.chat-words.gone', 'Wiadomość od zablokowanej osoby') : m.text ? linked(m.text) : null;
      return h(
        `div.chat-msg${mine ? '.mine' : ''}${first ? '.first' : ''}${m.sending && !m.failed ? '.sending' : ''}${m.failed ? '.failed' : ''}`,
        { dataset: { id: m.id ?? '' } },
        !mine ? h('span.chat-face', first ? HS.head({ name: nameOf(m.by) }, 30) : null) : null,
        h(
          'div.chat-bubbles',
          first && !mine && r?.kind === 'group' ? raw(h('b.chat-by', nameOf(m.by))) : null,
          h('div.chat-row', h('div.chat-bubble', said, m.join && !m.deleted && !m.blocked ? joinCard(m) : null, raw(h('time', fmt.time(m.at)))), more),
          m.failed ? h('div.chat-fail', icon('warning'), h('span.grow', m.failed), h('button.btn.sm', { type: 'button', onclick: () => send(current(), m.text, m.join, m.sending) }, 'Wyślij ponownie'), h('button.btn.sm.ghost', { type: 'button', onclick: () => (sending.set(current().key, sending.get(current().key).filter((x) => x !== m.sending)), drawFlow()) }, 'Usuń')) : null,
        ),
      );
    }
    function drawFlow() {
      const cur = current();
      if (!cur) return;
      const s = cur.room ? store.get(cur.room.id) : { list: [], loaded: true };
      const queue = (sending.get(cur.key) ?? []).map((x) => ({ id: null, by: S.me, at: x.at, text: x.text, join: x.join, sending: x, failed: x.failed }));
      if (cur.room && !s?.loaded) {
        clear(flow, s?.error ? HS.empty('warning', 'Nie udało się wczytać rozmowy', s.error, h('button.btn', { type: 'button', onclick: () => openRoomHere(cur.room.id) }, icon('refresh'), 'Spróbuj ponownie')) : h('div.chat-loading', h('span.spinner')));
        return;
      }
      const out = [];
      if (!s.more) out.push(h('div.chat-start', cur.room ? face(cur.room, 56) : head(cur.to, 56), raw(h('b', cur.room ? titleOf(cur.room) : nameOf(cur.to))), h('small', cur.room?.kind === 'group' ? 'Początek rozmowy w grupie. Wiadomości znikają po 30 dniach.' : 'Początek Waszej rozmowy. Wiadomości znikają po 30 dniach.')));
      else out.push(h('div.chat-loading', h('span.spinner')));
      let prev = null;
      for (const m of [...s.list, ...queue]) {
        if (!prev || midnight(prev.at) !== midnight(m.at)) out.push(h('div.chat-day', h('span', dayName(m.at))));
        const first = !prev || prev.sys || prev.by !== m.by || m.at - prev.at > 5 * 60_000 || midnight(prev.at) !== midnight(m.at);
        out.push(bubble(cur.room, m, first));
        prev = m;
      }
      clear(flow, out);
    }
    function drawTyping() {
      const cur = current();
      const who = cur?.room ? S.typing.filter((t) => t.room === cur.room.id && t.until > Date.now()).map((t) => nameOf(t.mc)) : [];
      clear(typingLine, who.length ? [h('i.chat-dots', h('i'), h('i'), h('i')), h('span', who.length === 1 ? `${who[0]} pisze…` : 'Kilka osób pisze…')] : null);
    }

    async function openRoomHere(id) {
      if (!store.get(id)?.loaded) {
        drawFlow();
        await load(id);
        if (!alive || current()?.room?.id !== id) return;
        drawFlow();
        toEnd();
      }
      read();
    }

    /* the field to write in */
    const input = h('textarea.input.chat-input', { rows: 1, placeholder: 'Napisz wiadomość…', 'aria-label': 'Napisz wiadomość' });
    const grow = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(132, input.scrollHeight + 2)}px`;
    };
    const left = h('span.chat-left');
    const sendBtn = h('button.btn.primary.chat-send', { type: 'submit', title: 'Wyślij (Enter)', 'aria-label': 'Wyślij' }, icon('send'));
    const typed = () => {
      const cur = current();
      const max = S.limits.text;
      if (cur) drafts.set(cur.key, input.value);
      const n = input.value.trim().length;
      left.textContent = n > max - 80 ? String(max - n) : '';
      left.classList.toggle('over', n > max);
      sendBtn.disabled = !n || n > max;
      grow();
    };
    input.addEventListener('input', () => {
      typed();
      const cur = current();
      if (cur?.room && input.value.trim() && Date.now() - typingSent > 3000) {
        typingSent = Date.now();
        api.chat.act('typing', { room: cur.room.id }).catch(() => {});
      }
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      submit();
    });
    function submit() {
      const cur = current();
      const text = input.value.trim();
      if (!cur || !text || text.length > S.limits.text) return;
      input.value = '';
      typed();
      atEnd = true;
      send(cur, text);
      input.focus();
    }
    function emojiMenu(anchor) {
      const box = h('div.chat-emoji', EMOJI.map((e) => raw(h('button', { type: 'button', onclick: () => put(e) }, e))));
      const put = (e) => {
        input.setRangeText(e, input.selectionStart, input.selectionEnd, 'end');
        typed();
        input.focus();
      };
      const was = main.querySelector('.chat-emoji');
      if (was) return was.remove();
      anchor.closest('.chat-write').append(box);
      const off = (e) => {
        if (box.contains(e.target) || anchor.contains(e.target)) return;
        box.remove();
        document.removeEventListener('mousedown', off);
      };
      document.addEventListener('mousedown', off);
      return undefined;
    }
    const writeRow = h(
      'form.chat-write',
      { onsubmit: (e) => (e.preventDefault(), submit()) },
      h('button.btn.ghost.icon', { type: 'button', title: 'Zaproś do gry', 'aria-label': 'Zaproś do gry', onclick: () => gameDialog() }, icon('gamepad')),
      h('div.chat-field', input, left),
      h('button.btn.ghost.icon', { type: 'button', title: 'Emotikony', 'aria-label': 'Emotikony', onclick: (e) => emojiMenu(e.currentTarget) }, icon('smile')),
      sendBtn,
    );

    function headBar(cur) {
      const r = cur.room;
      const group = r?.kind === 'group';
      const mc = r ? otherOf(r) : cur.to;
      const f = group ? null : friendOf(mc);
      const online = group ? r.members.filter((m) => m !== S.me && ['online', 'playing'].includes(friendOf(m)?.status)).length : 0;
      const more = h('button.btn.ghost.icon', { type: 'button', title: 'Więcej', 'aria-label': 'Więcej' }, icon('ellipsis'));
      more.onclick = () => {
        const blocked = S.blocks.includes(mc);
        HS.menu(more, [
          ...(group ? [{ icon: 'users', label: 'Osoby i ustawienia grupy', onClick: () => groupDialog(r.id) }] : []),
          ...(r ? [{ icon: r.muted ? 'bell' : 'bell-off', label: r.muted ? 'Włącz powiadomienia' : 'Wycisz rozmowę', onClick: () => act('mute', { room: r.id, on: !r.muted }) }] : []),
          ...(group ? [{ icon: 'logout', label: 'Wyjdź z grupy', onClick: () => leave(r) }] : []),
          ...(!group && r ? [{ icon: 'eye-off', label: 'Ukryj rozmowę', onClick: () => act('hide', { room: r.id }).then(() => pick(null)) }] : []),
          ...(!group ? [{ icon: 'ban', label: blocked ? 'Odblokuj' : 'Zablokuj', onClick: () => (blocked ? act('unblock', { mc }, 'Odblokowano.') : block(mc)) }] : []),
        ]);
      };
      return h(
        'header.chat-head',
        h('button.btn.ghost.icon.chat-back', { type: 'button', title: 'Rozmowy', 'aria-label': 'Rozmowy', onclick: () => pick(null) }, icon('chevron-left')),
        r ? face(r, 38) : head(mc, 38),
        h('div.grow', { style: { minWidth: 0 } }, raw(h('b.ellipsis', r ? titleOf(r) : nameOf(mc))), h('small.ellipsis', group ? `${people(r.members.length)}${online ? ` · ${online} online` : ''}` : f ? HS.friendsUi.statusLine(f) : 'Nie jesteście znajomymi')),
        f?.status === 'playing' ? h('button.btn.sm.join-game', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, () => HS.friendsUi.joinGame(f)) }, icon('play'), 'Dołącz do gry') : null,
        group ? h('button.btn.sm', { type: 'button', onclick: () => groupDialog(r.id) }, icon('users'), 'Osoby') : null,
        more,
      );
    }
    const headBox = h('div');
    const footBox = h('div');
    const empty = h('div.chat-none', HS.empty('chat', 'Wybierz rozmowę', 'Kliknij znajomego po lewej albo załóż grupę – do 20 osób.'));

    /* ── windows ── */
    async function block(mc) {
      const name = nameOf(mc);
      if (!(await HS.confirmDialog({ title: `Zablokować ${name}?`, text: 'Zniknie z Twoich znajomych i nie napisze do Ciebie ani Cię nie zaprosi. W grupach nie zobaczysz jego wiadomości. Możesz to potem cofnąć.', confirm: 'Zablokuj', danger: true }))) return;
      await act('block', { mc }, 'Zablokowano.');
      HS.friendsUi.reload();
    }
    async function leave(r) {
      if (!(await HS.confirmDialog({ title: `Wyjść z grupy „${r.name}”?`, text: r.owner === S.me && r.members.length > 1 ? 'Grupę przejmie osoba, która jest w niej najdłużej. Wrócisz tylko wtedy, gdy ktoś Cię doda.' : 'Wrócisz tylko wtedy, gdy założyciel doda Cię ponownie.', confirm: 'Wyjdź', danger: true }))) return;
      if (await act('leave', { room: r.id })) pick(null);
    }
    function reportDialog(r, m) {
      let reason = null;
      const note = h('input.input', { maxLength: 200, placeholder: 'Dopisz coś, jeśli chcesz', 'aria-label': 'Dopisek' });
      const go = h('button.btn.primary', { type: 'button', disabled: true }, icon('flag'), 'Zgłoś');
      go.onclick = () =>
        HS.busy(go, async () => {
          const res = await act('report', { room: r.id, id: m.id, reason, note: note.value });
          if (!res) return;
          w.close();
          toast('ok', res.already ? 'Ta wiadomość jest już zgłoszona – zespół ją sprawdzi.' : 'Dziękujemy – zespół sprawdzi tę wiadomość.');
        });
      const w = HS.modal({
        title: 'Zgłoś wiadomość',
        icon: 'flag',
        body: [
          raw(h('blockquote.chat-quote', h('b', nameOf(m.by)), h('span', m.text || m.join?.server || ''))),
          h('div.chat-reasons', REASONS.map(([id, label]) => h('label.check', h('input', { type: 'radio', name: 'chat-reason', onchange: () => ((reason = id), (go.disabled = false)) }), h('span', label)))),
          note,
          h('p.hint.chat-gap', 'Zespół Hammera zobaczy tę wiadomość i pięć wcześniejszych. Innych rozmów nie widzi.'),
        ],
        foot: [h('button.btn.ghost', { type: 'button', onclick: () => w.close() }, 'Anuluj'), go],
      });
    }
    /** Friends to tick → { el, picked } */
    function friendPicker(list, max, changed) {
      const picked = new Set();
      const el = h(
        'div.chat-pick',
        list.map((f) =>
          h('label.chat-pick-row', h('input', { type: 'checkbox', onchange: (e) => {
            if (e.target.checked && picked.size >= max) return void (e.target.checked = false);
            picked[e.target.checked ? 'add' : 'delete'](f.mc);
            changed(picked.size);
          } }), HS.head({ name: f.name }, 30), raw(h('b.ellipsis.grow', f.name)), h(`i.fdot.${f.status}`)),
        ),
      );
      return { el, picked };
    }
    function iconPicker(value, changed) {
      const box = h('div.chat-icons', { role: 'radiogroup', 'aria-label': 'Ikonka grupy' });
      const drawIcons = () => clear(box, GROUP_ICONS.map((ic) => h(`button${ic === value ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': String(ic === value), 'aria-label': 'Ikonka', onclick: () => ((value = ic), changed(ic), drawIcons()) }, icon(ic))));
      drawIcons();
      return box;
    }
    function newGroup() {
      const friends = HS.friendsUi.known();
      if (!friends.length) return void toast('info', 'Najpierw dodaj znajomych – grupę zakłada się z nimi.', 6000, { label: 'Znajomi', onClick: () => HS.go('friends') });
      let ic = 'users';
      const name = h('input.input', { maxLength: 30, placeholder: 'np. Ekipa z survivala', 'aria-label': 'Nazwa grupy' });
      const go = h('button.btn.primary', { type: 'button', disabled: true }, icon('users'), 'Załóż grupę');
      const check = () => (go.disabled = name.value.trim().length < 2 || !pickBox.picked.size);
      const pickBox = friendPicker(friends, S.limits.members - 1, check);
      name.addEventListener('input', check);
      go.onclick = () =>
        HS.busy(go, async () => {
          const res = await act('group', { name: name.value.trim(), icon: ic, members: [...pickBox.picked] });
          if (!res?.room) return;
          w.close();
          pick({ room: res.room.id });
        });
      const w = HS.modal({ title: 'Nowa grupa', icon: 'users', body: h('div.chat-group', HS.field('Nazwa', name), HS.field('Ikonka', iconPicker(ic, (v) => (ic = v))), HS.field('Znajomi w grupie', pickBox.el, `Do ${S.limits.members} osób razem z Tobą.`)), foot: [h('button.btn.ghost', { type: 'button', onclick: () => w.close() }, 'Anuluj'), go] });
      return undefined;
    }
    /** Who is in the group; its owner adds, removes and changes the name and the picture. */
    function groupDialog(id) {
      const body = h('div.chat-group');
      const w = HS.modal({ title: 'Osoby i ustawienia grupy', icon: 'users', body, onClose: () => off() });
      let last = '';
      const drawGroup = () => {
        const r = roomOf(id);
        if (!r) return w.close();
        const look = JSON.stringify([r.name, r.icon, r.owner, r.members]);
        if (look === last) return undefined;
        last = look;
        const boss = r.owner === S.me;
        const name = h('input.input', { value: r.name, maxLength: 30, 'aria-label': 'Nazwa grupy' });
        const outside = HS.friendsUi.known().filter((f) => !r.members.includes(f.mc));
        const add = h('button.btn', { type: 'button', disabled: !outside.length || r.members.length >= S.limits.members }, icon('user-plus'), 'Dodaj osobę');
        add.onclick = () => HS.menu(add, outside.map((f) => ({ node: HS.head({ name: f.name }, 22), label: f.name, raw: true, onClick: () => act('add', { room: id, mc: f.mc }) })));
        const memberRow = (mc) =>
          h(
            'div.friend',
            head(mc, 34),
            h('div.grow', { style: { minWidth: 0 } }, raw(h('b.ellipsis', nameOf(mc))), h('small', mc === r.owner ? 'Założyciel grupy' : mc === S.me ? 'Ty' : friendOf(mc) ? HS.friendsUi.statusLine(friendOf(mc)) : 'W grupie')),
            boss && mc !== S.me ? h('button.btn.sm.ghost', { type: 'button', onclick: async () => {
              if (await HS.confirmDialog({ title: `Usunąć ${nameOf(mc)} z grupy?`, text: 'Nie zobaczy już nowych wiadomości.', confirm: 'Usuń', danger: true })) act('kick', { room: id, mc });
            } }, icon('user-minus'), 'Usuń') : null,
          );
        return clear(
          body,
          boss
            ? h('form.chat-rename', { onsubmit: (e) => {
                e.preventDefault();
                if (name.value.trim().length >= 2) act('edit', { room: id, name: name.value.trim(), icon: r.icon }, 'Zapisano.');
              } }, HS.field('Nazwa', name), h('button.btn', { type: 'submit' }, icon('check'), 'Zapisz'))
            : null,
          boss ? HS.field('Ikonka', iconPicker(r.icon, (ic) => act('edit', { room: id, name: r.name, icon: ic }))) : null,
          h('div.chat-members-head', h('b.grow', people(r.members.length)), boss ? add : null),
          h('div.friends', [r.owner, ...r.members.filter((m) => m !== r.owner)].filter(Boolean).map(memberRow)),
          h('div.row.chat-group-foot', h('button.btn.ghost', { type: 'button', onclick: () => (w.close(), leave(r)) }, icon('logout'), 'Wyjdź z grupy'), boss ? h('button.btn.danger', { type: 'button', onclick: async () => {
            if (await HS.confirmDialog({ title: `Usunąć grupę „${r.name}”?`, text: 'Grupa i wszystkie jej wiadomości znikną u wszystkich. Tego nie da się cofnąć.', confirm: 'Usuń grupę', danger: true })) (w.close(), await act('close', { room: id }), pick(null));
          } }, icon('trash'), 'Usuń grupę') : null),
        );
      };
      const off = bus.on('chat', drawGroup);
      drawGroup();
    }
    /** „Zaproś do gry”: where this player is now first, then the servers of the picked instance, or an address. */
    async function gameDialog() {
      const cur = current();
      if (!cur) return;
      const inst = state.instance;
      const [places, servers] = await Promise.all([api.chat.places().catch(() => []), inst ? api.servers.list(inst.id).catch(() => []) : []]);
      const all = [
        ...places.map((p) => ({ ...p, label: p.world ? 'Twój świat albo serwer dla znajomych' : 'Tu teraz grasz' })),
        ...(Array.isArray(servers) ? servers : servers?.servers ?? []).filter((x) => x?.address && !places.some((p) => p.server === x.address)).slice(0, 12).map((x) => ({ server: x.address, name: x.name ?? '', version: inst.mcVersion, loader: inst.loader, world: false, label: 'Z Twojej listy serwerów' })),
      ];
      const ask = (p) => {
        w.close();
        atEnd = true;
        send(cur, '', { server: p.server, version: p.version ?? '', loader: p.loader ?? '', name: p.name ?? '', world: p.world === true });
      };
      const own = h('input.input', { placeholder: 'mc.przyklad.pl', maxLength: 120, spellcheck: false, 'aria-label': 'Adres serwera' });
      const w = HS.modal({
        title: 'Zaproś do gry',
        icon: 'gamepad',
        body: [
          h('p.muted', 'Wyślij serwer – druga osoba dołączy jednym kliknięciem, a launcher dobierze dobrą wersję.'),
          h('div.chat-places', all.map((p) => h('button.chat-place', { type: 'button', onclick: () => ask(p) }, h('span.chat-join-ic', icon(p.world ? 'globe' : 'server')), h('span.grow', { style: { minWidth: 0 } }, raw(h('b.ellipsis', p.name || p.server)), h('small.ellipsis', p.label)), icon('send')))),
          h('form.friend-add', { onsubmit: (e) => {
            e.preventDefault();
            const server = own.value.trim().toLowerCase();
            if (!/^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+(:\d{1,5})?$/.test(server)) return void toast('warning', 'Wpisz adres serwera, np. mc.przyklad.pl.');
            ask({ server, version: inst?.mcVersion, loader: inst?.loader });
          } }, own, h('button.btn', { type: 'submit' }, icon('send'), 'Wyślij')),
        ],
      });
    }

    /* ── everything together ── */
    const shell = h(
      'div.chat-shell',
      h('aside.chat-side', h('div.chat-side-head', search, h('button.btn.icon', { type: 'button', title: 'Nowa grupa', 'aria-label': 'Nowa grupa', onclick: () => newGroup() }, icon('user-plus'))), listBox, h('button.btn.chat-new', { type: 'button', onclick: () => newGroup() }, icon('users'), 'Nowa grupa')),
      main,
    );
    const note = h('div.chat-note', { hidden: true });
    function draw() {
      if (!alive) return;
      if (!status || !S) return void clear(page, h('div.skeleton', { style: { height: '220px' } }));
      const start = (title, text, btn) => clear(page, HS.pageHead({ icon: 'chat', title: 'Czat', text: 'Pisz ze znajomymi i w grupach – tutaj i w grze.' }), intro(title, text, btn));
      if (!status.signedIn) return void start('Zaloguj się, żeby pisać', 'Czat działa z Twoim kontem Minecraft – zaloguj się kontem Microsoft.', h('button.btn.primary', { type: 'button', onclick: () => HS.login() }, icon('microsoft'), 'Zaloguj się'));
      if (!S.friendsOn) return void start('Włącz znajomych, żeby pisać', 'Piszesz tylko z ludźmi, których masz w znajomych – nikt obcy do Ciebie nie napisze.', h('button.btn.primary', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, async () => (await attempt(() => api.social.enableFriends())) && begin()) }, icon('users'), 'Włącz znajomych i czat'));
      if (!S.chatOn) return void start('Czat jest wyłączony', 'Nikt do Ciebie teraz nie napisze. Możesz go włączyć w każdej chwili.', h('button.btn.primary', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, async () => (await attempt(() => api.chat.setOn(true))) && begin()) }, icon('chat'), 'Włącz czat'));
      if (S.status === 'missing') return void start('Czat ruszy już niedługo', 'Strona Hammer Launchera jeszcze go nie włączyła. Zajrzyj tu za jakiś czas – sam się pojawi.', null);
      if (shell.parentNode !== page) clear(page, note, shell);
      note.hidden = S.status === 'on' && !S.ban;
      if (!note.hidden) clear(note, icon(S.ban ? 'ban' : 'wifi'), h('span', S.ban ?? (S.status === 'connecting' ? 'Łączę z czatem…' : 'Brak połączenia – próbuję ponownie. Wiadomości dojdą, gdy wróci internet.')));
      drawList();
      const cur = current();
      shell.classList.toggle('one', Boolean(cur));
      api.chat.seen(cur?.room?.id ?? null).catch(() => {});
      if (!cur) {
        drawnKey = null;
        return void (empty.parentNode === main || clear(main, empty));
      }
      const fresh = drawnKey !== cur.key;
      if (fresh || headBox.parentNode !== main) clear(main, headBox, h('div.chat-body', flow, down), typingLine, footBox);
      clear(headBox, headBar(cur));
      const why = cur.room && !cur.room.can ? cur.room.why : S.ban;
      if (why) clear(footBox, h('div.chat-cannot', icon('lock'), h('span', why)));
      else if (writeRow.parentNode !== footBox) clear(footBox, writeRow);
      const stay = !fresh && !atEnd;
      const top = flow.scrollTop;
      const had = flow.lastElementChild?.dataset?.id;
      drawFlow();
      drawTyping();
      if (stay) {
        flow.scrollTop = top;
        if (cur.room?.unread && flow.lastElementChild?.dataset?.id !== had) down.hidden = false;
      } else toEnd();
      if (fresh) {
        drawnKey = cur.key;
        input.value = drafts.get(cur.key) ?? '';
        typed();
        if (!why) setTimeout(() => alive && !document.querySelector('.overlay') && input.focus(), 30);
      }
      if (cur.room && !store.get(cur.room.id)?.loaded) openRoomHere(cur.room.id);
      else read();
    }
    const intro = (title, text, btn) => {
      const point = (ic, t, x) => h('div.why-item', h('span.why-icon', icon(ic)), h('div', h('b', t), h('p', x)));
      return h(
        'section.card.chat-intro',
        h('h2', title),
        h('p.muted', text),
        h('div.why', point('chat', 'W launcherze i w grze', 'Ta sama rozmowa tu i w Minecrafcie z Hammer Client – odpiszesz bez wychodzenia z gry.'), point('users', 'Grupy ze znajomymi', 'Własna nazwa, ikonka i do 20 osób.'), point('lock', 'Tylko znajomi', 'Możesz kogoś zablokować albo zgłosić. Wiadomości znikają po 30 dniach.')),
        btn ? h('div.chat-intro-go', btn) : null,
      );
    };

    async function begin() {
      try {
        [status, S] = await Promise.all([api.social.status(), api.chat.state()]);
      } catch {
        status ??= { signedIn: true };
      }
      if (!alive) return;
      draw();
      if (S?.on) HS.friendsUi.refresh();
    }
    begin();
    const tick = setInterval(() => alive && S && drawTyping(), 1500);
    const offs = [bus.on('chat', () => HS.afterPress(draw)), bus.on('friends', () => S && status && HS.afterPress(draw)), bus.on('accounts', () => begin())];
    window.addEventListener('focus', read);
    return () => {
      alive = false;
      shown = false;
      clearInterval(tick);
      window.removeEventListener('focus', read);
      offs.forEach((f) => f());
      api.chat.seen(null).catch(() => {});
    };
  }

  HS.chatUi = { openRoom, openFriend, unread: () => S?.unread ?? 0, enabled: () => S?.chatOn !== false, start: async () => ((S = await api.chat.state().catch(() => S)), bus.emit('chat', S)) };
  HS.views.chat = { title: 'Czat', icon: 'chat', render };
})();
