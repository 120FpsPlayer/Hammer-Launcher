'use strict';
/* „Klipy” – the videos the player saved in the game with one key (src/main/clips.js), the second half of Galeria: tiles that play
   under the mouse, a viewer with the player's own controls. The files are the player's, in Filmy → Hammer Klipy. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;
  const PAGE = 24; // every tile opens its file for the first picture

  const length = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '');
  const when = (ms) => new Date(ms).toLocaleString(HS.locale(), { dateStyle: 'long', timeStyle: 'short' });

  function viewer(clips, start, onChange) {
    let i = start;
    const video = h('video', { controls: true, autoplay: true, preload: 'auto' });
    const title = h('b');
    const sub = h('span');
    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      video.pause();
      video.removeAttribute('src'); // lets go of the file: it can be moved or removed at once
      video.load();
      box.remove();
    };
    const show = (n) => {
      if (!clips.length) return close();
      i = (n + clips.length) % clips.length;
      const c = clips[i];
      video.src = c.url;
      title.textContent = when(c.takenAt);
      sub.textContent = `${fmt.size(c.size)} · ${i + 1} z ${clips.length}`;
    };
    const onKey = (e) => {
      if (document.querySelector('#modal-root .overlay')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'PageUp') show(i - 1);
      else if (e.key === 'PageDown') show(i + 1);
    };
    const now = () => clips[i];
    const box = h(
      'div.lightbox.clip-box',
      { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Klip' },
      h(
        'div.lb-top',
        icon('video'),
        h('div.grow.ellipsis', title, ' ', sub),
        h('button.btn.sm.primary', { type: 'button', title: 'Przytnij, dodaj napis i muzykę, zapisz pionowo na TikToka', 'data-act': 'montage', onclick: () => { const cur = now(); close(); HS.clipEditor.open(cur); } }, icon('scissors'), 'Montuj'),
        h('button.btn.sm', { type: 'button', title: 'Stąd przeciągniesz film na Discorda albo wyślesz na telefon', onclick: () => attempt(() => api.clips.show(now().file)) }, icon('folder'), 'Pokaż w folderze'),
        h('button.btn.sm', { type: 'button', onclick: () => (video.pause(), attempt(() => api.clips.play(now().file))) }, icon('external'), 'Otwórz w odtwarzaczu'),
        h(
          'button.btn.sm.danger',
          {
            type: 'button',
            onclick: async () => {
              const cur = now();
              if (!(await HS.confirmDialog({ title: 'Usunąć klip?', text: `${cur.file} trafi do kosza.`, confirm: 'Usuń', danger: true }))) return;
              video.pause();
              video.removeAttribute('src');
              video.load();
              if (await attempt(() => api.clips.remove(cur.file))) {
                clips.splice(clips.indexOf(cur), 1);
                onChange();
                show(i);
              } else show(i);
            },
          },
          icon('trash'),
          'Usuń',
        ),
        h('button.btn.ghost.sm.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: close }, icon('close')),
      ),
      h('div.lb-img', { onclick: (e) => e.target.classList.contains('lb-img') && close() }, video, clips.length > 1 ? [h('button.lb-nav.prev', { type: 'button', 'aria-label': 'Poprzedni', onclick: () => show(i - 1) }, icon('chevron-right')), h('button.lb-nav.next', { type: 'button', 'aria-label': 'Następny', onclick: () => show(i + 1) }, icon('chevron-right'))] : null),
    );
    document.body.append(box);
    document.addEventListener('keydown', onKey, true);
    document.activeElement?.blur?.();
    show(start);
  }

  function tile(clips, c, redraw) {
    const video = h('video', { muted: true, loop: true, playsInline: true, preload: 'metadata', src: `${c.url}#t=0.1`, tabIndex: -1, 'aria-hidden': 'true' });
    const time = h('span.clip-time');
    video.addEventListener('loadedmetadata', () => (time.textContent = length(video.duration)));
    return h(
      'button.shot.clip',
      { type: 'button', title: c.file, onclick: () => viewer(clips, clips.indexOf(c), redraw), onmouseenter: () => video.play().catch(() => null), onmouseleave: () => video.pause() },
      video,
      h('span.clip-play', icon('play')),
      time,
      h('div.meta', h('span.ellipsis', when(c.takenAt)), h('span', fmt.size(c.size))),
    );
  }

  /** Draws the clips into `grid`; `count` says how many. → { load } */
  function mount(grid, count) {
    let clips = [];
    let shown = PAGE;
    let asked = 0;
    const settings = () => HS.settingsUi.show('clips');
    function draw() {
      count.textContent = clips.length ? `${fmt.count(clips.length, 'klip', 'klipy', 'klipów')} · ${fmt.size(clips.reduce((n, c) => n + c.size, 0))}` : '';
      const c = Object(state.settings.clips);
      if (!clips.length) {
        return clear(grid, h('div.card', c.on
          ? HS.empty('video', 'Nie masz jeszcze klipów', `W grze naciśnij F8 – ostatnie ${c.seconds} s zapisze się jako film i pojawi się tutaj.`, h('button.btn', { type: 'button', onclick: settings }, icon('gear'), 'Ustawienia klipów'))
          : HS.empty('video', 'Klipy są wyłączone', 'Włącz je, a w grze jeden klawisz zapisze ostatnie sekundy jako film – gotowy na TikToka albo Discorda.', h('button.btn.primary', { type: 'button', onclick: settings }, icon('video'), 'Włącz w ustawieniach'))));
      }
      clear(
        grid,
        h('div.shots', clips.slice(0, shown).map((x) => tile(clips, x, draw))),
        h('div.clip-foot',
          clips.length > shown ? h('button.btn', { type: 'button', onclick: () => ((shown += PAGE), draw()) }, icon('chevron-down'), `Pokaż więcej (${clips.length - shown})`) : null,
          h('button.btn.ghost', { type: 'button', onclick: () => attempt(() => api.clips.folder()) }, icon('folder'), 'Otwórz folder z klipami'),
          h('button.btn.ghost', { type: 'button', onclick: settings }, icon('gear'), 'Ustawienia klipów')),
      );
    }
    async function load() {
      const mine = ++asked;
      const found = await attempt(() => api.clips.list());
      if (mine !== asked || !grid.isConnected) return;
      clips = found ?? [];
      draw();
    }
    return { load };
  }

  /* ── Ustawienia → „Klipy z gry” ── */
  const QUALITY = [{ value: 'light', label: 'Lekka (720p, 30 klatek)' }, { value: 'normal', label: 'Dobra (1080p, 30 klatek)' }, { value: 'high', label: 'Najlepsza (1080p, 60 klatek)' }];
  function card(row) {
    const box = h('section.card.clip-card', { 'data-clips': '' });
    const set = (patch) => attempt(() => state.setSettings({ clips: { ...state.settings.clips, ...patch } }));
    const problem = h('p.hint.warn', { hidden: true });
    function draw() {
      const c = Object(state.settings.clips);
      clear(
        box,
        h('div.card-head', icon('video'), h('h2', 'Klipy z gry')),
        row('Nagrywaj klipy', 'Jeden klawisz w grze (F8, zmienisz go w Hammer Mody → Ustawienia → Klawisze) zapisuje ostatnie sekundy jako film. Nagrywa się tylko okno gry z Hammer Client, a filmy zostają na Twoim komputerze: Filmy → Hammer Klipy. Nagrywanie trochę obciąża kartę graficzną.', HS.saved(HS.toggle(c.on), async (v) => {
          const res = await set({ on: v });
          if (res) draw();
          return res;
        })),
        c.on
          ? [
              row('Długość klipu', 'Ile ostatnich sekund ma się zapisać.', HS.saved(HS.select([15, 30, 45, 60, 90].map((s) => ({ value: String(s), label: `${s} s` })), String(c.seconds)), (v) => set({ seconds: Number(v) }))),
              row('Jakość klipów', 'Słabszy komputer: wybierz „Lekka”.', HS.saved(HS.select(QUALITY, c.quality), (v) => set({ quality: v }))),
              row('Dźwięk w klipach', 'Nagrywa się wszystko, co słychać z komputera – także muzyka i rozmowy na Discordzie. Mikrofonu launcher nie nagrywa.', HS.saved(HS.toggle(c.sound), (v) => set({ sound: v }))),
              row('Twoje klipy', 'Znajdziesz je też w Galerii, w zakładce „Klipy”.', h('div.row', h('button.btn.sm', { type: 'button', onclick: () => HS.openClips() }, icon('video'), 'Zobacz klipy'), h('button.btn.sm.ghost', { type: 'button', onclick: () => attempt(() => api.clips.folder()) }, icon('folder'), 'Otwórz folder'))),
              problem,
            ]
          : null,
      );
      if (c.on) {
        api.clips.status().then((s) => {
          problem.hidden = !s?.error;
          problem.textContent = s?.error ? `Ostatnie nagrywanie się nie udało: ${s.error}` : '';
        }, () => null);
      }
    }
    draw();
    return { el: box, draw };
  }

  HS.clipsUi = { mount, card };
})();
