'use strict';
/* Galeria – screenshots taken in game (F2) from every instance, with a full-screen viewer. From the viewer a
   screenshot can be shared as a link: it is uploaded to an outside host (launcher.config.json → screenshotShare),
   after the player has read what that means and said yes. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  let openFilter = null; // HS.openGallery(instanceId): the instance the next visit shows
  let half = 'shots'; // Zrzuty | Klipy (views/clips.js) – as it was left
  let shareInfo = null; // { available, hours, service, ask } – asked once per visit of the tab

  const hoursText = (n) => `${n} ${fmt.plural(n, 'godzinie', 'godzinach', 'godzinach')}`;

  /**
   * The question before a screenshot leaves the computer, in plain words. Resolves { remember } on yes
   * (remember = „Nie pytaj ponownie” was ticked), null on no.
   */
  function consentDialog(info) {
    return new Promise((resolve) => {
      let done = false;
      const again = h('input', { type: 'checkbox' });
      const finish = (v) => {
        if (done) return;
        done = true;
        m.close();
        resolve(v);
      };
      const point = (ic, title, text) => h('div.why-item', h('span.why-icon', icon(ic)), h('div', h('b', title), h('p', text)));
      const cancel = h('button.btn.ghost', { type: 'button', onclick: () => finish(null) }, 'Anuluj');
      const m = HS.modal({
        title: 'Udostępnić ten zrzut ekranu jako link?',
        icon: 'link',
        body: h(
          'div.why',
          point('upload', 'Obraz opuści Twój komputer', `Launcher wyśle ten zrzut ekranu do serwisu ${info.service} i skopiuje link do niego.`),
          point('globe', 'To zewnętrzny serwis', 'Nie prowadzi go HammerShop – nie mamy wpływu na to, co się tam dzieje z plikami.'),
          point('eye', 'Zobaczy go każdy, kto ma link', 'Link nie ma hasła. Nie wysyłaj zrzutów, na których widać coś prywatnego.'),
          point('clock', `Zniknie po ${hoursText(info.hours)}`, 'Wcześniej nie da się go usunąć – wysłania nie można cofnąć.'),
          h('label.check', { style: { marginTop: '4px' } }, again, 'Nie pytaj ponownie'),
        ),
        foot: [cancel, h('button.btn.primary', { type: 'button', onclick: () => finish({ remember: again.checked }) }, icon('upload'), 'Wyślij i skopiuj link')],
        onClose: () => finish(null),
      });
      // A stray Enter must not send anything: the keyboard starts on „Anuluj”.
      setTimeout(() => cancel.isConnected && cancel.focus(), 60);
    });
  }

  /** The link, once the upload is done (it is on the clipboard already). */
  function linkDialog(res) {
    const until = new Date(res.expiresAt).toLocaleString(HS.locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const m = HS.modal({
      title: 'Link do zrzutu ekranu',
      icon: 'check-circle',
      body: h(
        'div.form',
        h('p.muted', 'Link jest w schowku – wklej go np. na Discordzie.'),
        h('div.row', h('input.input', { value: res.url, readOnly: true, 'aria-label': 'Link do zrzutu ekranu', onfocus: (e) => e.target.select() }), h('button.btn.primary', { type: 'button', onclick: () => HS.copyText(res.url, 'Skopiowano link do zrzutu ekranu.') }, icon('copy'), 'Kopiuj link')),
        h('div.hint', `Obraz zniknie po ${hoursText(res.hours)} – ${until}. Do tego czasu zobaczy go każdy, kto dostanie link.`),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => HS.open(res.url) }, icon('external'), 'Otwórz w przeglądarce'), h('button.btn', { type: 'button', onclick: () => m.close() }, 'Gotowe')],
    });
  }

  /** „Udostępnij link”: the question (unless the player switched it off), the upload, the link on the clipboard. */
  async function shareLink(shot, btn) {
    const info = shareInfo;
    if (!info?.available) return;
    let consent = null;
    if (info.ask) {
      consent = await consentDialog(info);
      if (!consent) return;
    }
    const res = await HS.busy(btn, () => attempt(() => api.gallery.share(shot.instanceId, shot.file, consent ? { agreed: true, remember: consent.remember } : {})));
    if (consent?.remember) {
      shareInfo = { ...info, ask: false };
      state.settings = await api.settings.get().catch(() => state.settings); // the switch in Ustawienia follows
    }
    if (!res?.url) return;
    await HS.copyText(res.url, 'Link do zrzutu ekranu jest w schowku.');
    linkDialog(res);
  }

  /* ── Galeria graczy: a screenshot sent to the website's gallery (the team looks at it first – social.js) ── */
  const website = () => {
    const w = String(state.info?.config?.website ?? '').replace(/\/+$/, '');
    return /^https:\/\/[^\s/]+/.test(w) ? w : '';
  };
  const STATES = { pending: ['Czeka na zespół', 'warn', 'clock'], approved: ['W galerii', 'ok', 'check'], rejected: ['Odrzucony', 'err', 'x-circle'] };

  function uploadDialog(shot) {
    const title = h('input.input', { maxLength: 80, placeholder: 'np. Zamek na górze o zachodzie słońca', 'aria-label': 'Tytuł' });
    const world = h('input.input', { maxLength: 60, placeholder: 'np. Survival z ekipą', 'aria-label': 'Świat albo serwer' });
    const problem = h('div.hint.warn', { hidden: true });
    const send = h('button.btn.primary', { type: 'button' }, icon('upload'), 'Wyślij do galerii');
    const point = (ic, head, text) => h('div.why-item', h('span.why-icon', icon(ic)), h('div', h('b', head), h('p', text)));
    const m = HS.modal({
      title: 'Wyślij do galerii graczy',
      icon: 'images',
      wide: true,
      body: h(
        'div.form',
        h('img.upload-preview', { src: shot.url, alt: '' }),
        HS.field('Tytuł', title),
        HS.field('Świat albo serwer (nieobowiązkowo)', world),
        h('div.why', point('eye', 'Zespół najpierw go obejrzy', 'Zrzut pojawi się na stronie Hammer Launchera, gdy zespół go zatwierdzi. Zobaczy go wtedy każdy – razem z Twoim nickiem Minecraft.'), point('trash', 'Możesz go usunąć', 'W każdej chwili – przycisk ze zdjęciami obok „Odśwież” na tej stronie.')),
        problem,
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), send],
    });
    send.onclick = async () => {
      problem.hidden = true;
      if (title.value.trim().length < 2) {
        problem.textContent = 'Nadaj zrzutowi krótki tytuł.';
        problem.hidden = false;
        return title.focus();
      }
      const res = await HS.busy(send, () => attempt(() => api.social.galleryUpload(shot.instanceId, shot.file, { title: title.value, world: world.value }), 'Wysłano – zrzut pojawi się w galerii, gdy zespół go zatwierdzi.'));
      if (res) m.close();
    };
  }

  /** „Moje zrzuty w galerii”: what was sent, in what state, and deleting. Asks the website only when opened. */
  async function mineDialog(btn) {
    const list = await HS.busy(btn, () => attempt(() => api.social.galleryMine()));
    if (!list) return;
    const box = h('div.my-pictures');
    const draw = () =>
      clear(
        box,
        list.length
          ? list.map((p) =>
              h(
                'div.my-picture',
                h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', p.title)), h('small', [p.world, p.at ? fmt.ago(p.at) : null].filter(Boolean).join(' · ')), p.state === 'rejected' && p.note ? h('small.dim', p.note) : null),
                HS.chip(...STATES[p.state]),
                p.url && website() ? h('button.btn.ghost.sm.icon', { type: 'button', title: 'Zobacz na stronie', 'aria-label': 'Zobacz na stronie', onclick: () => HS.open(`${website()}/launcher/galeria`) }, icon('external')) : null,
                h('button.btn.ghost.sm.icon', {
                  type: 'button',
                  title: 'Usuń z galerii',
                  'aria-label': 'Usuń z galerii',
                  onclick: async (e) => {
                    if (!(await HS.confirmDialog({ title: 'Usunąć zrzut z galerii graczy?', text: `„${p.title}” zniknie ze strony. Plik na Twoim komputerze zostaje.`, confirm: 'Usuń', danger: true }))) return;
                    if (await HS.busy(e.currentTarget, () => attempt(() => api.social.galleryRemove(p.id), 'Usunięto zrzut z galerii graczy.'))) {
                      list.splice(list.indexOf(p), 1);
                      draw();
                    }
                  },
                }, icon('trash')),
              ),
            )
          : HS.empty('images', 'Nie wysłano jeszcze żadnego zrzutu', 'Otwórz zrzut ekranu i kliknij „Do galerii graczy”.'),
      );
    draw();
    const m = HS.modal({ title: 'Moje zrzuty w galerii graczy', icon: 'images', body: box, foot: [website() ? h('button.btn.ghost', { type: 'button', onclick: () => HS.open(`${website()}/launcher/galeria`) }, icon('external'), 'Galeria na stronie') : null, h('button.btn', { type: 'button', onclick: () => m.close() }, 'Gotowe')] });
  }

  function viewer(shots, start, onChange) {
    let i = start;
    const img = h('img', { alt: '' });
    const title = HS.raw(h('b')); // the instance's name
    const sub = h('span');
    const close = () => {
      document.removeEventListener('keydown', onKey);
      box.remove();
    };
    const show = (n) => {
      if (!shots.length) return close();
      i = (n + shots.length) % shots.length;
      const s = shots[i];
      img.src = s.url;
      title.textContent = s.instanceName;
      sub.textContent = `${new Date(s.takenAt).toLocaleString(HS.locale(), { dateStyle: 'long', timeStyle: 'short' })} · ${i + 1} z ${shots.length}`;
    };
    const onKey = (e) => {
      if (document.querySelector('#modal-root .overlay')) return; // a dialog is open on top: the keys are its own
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') show(i - 1);
      else if (e.key === 'ArrowRight') show(i + 1);
    };
    const s = () => shots[i];
    const box = h(
      'div.lightbox',
      { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Zrzut ekranu' },
      h(
        'div.lb-top',
        icon('image'),
        h('div.grow.ellipsis', title, ' ', sub),
        // Only when a host is configured (launcher.config.json → screenshotShare.url).
        shareInfo?.available ? h('button.btn.sm', { title: 'Wyślij zrzut do zewnętrznego serwisu i skopiuj link', onclick: (e) => shareLink(s(), e.currentTarget) }, icon('link'), 'Udostępnij link') : null,
        h('button.btn.sm', { title: 'Wyślij zrzut do galerii graczy na stronie Hammer Launchera', onclick: () => uploadDialog(s()) }, icon('images'), 'Do galerii graczy'),
        // Edytor zrzutów: the edited copy is a new file – it joins the list and the viewer shows it
        h(
          'button.btn.sm',
          {
            title: 'Przytnij, dodaj napis albo złotą ramkę – zapisze się jako nowy plik',
            onclick: () =>
              HS.screenEditUi.open(s(), (entry) => {
                shots.unshift(entry);
                onChange(entry);
                show(0);
              }),
          },
          icon('crop'),
          'Edytuj',
        ),
        h('button.btn.sm', { onclick: () => attempt(() => api.gallery.copy(s().instanceId, s().file), 'Skopiowano obraz do schowka.') }, icon('copy'), 'Kopiuj'),
        h('button.btn.sm', { onclick: () => attempt(() => api.gallery.show(s().instanceId, s().file)) }, icon('folder'), 'Pokaż w folderze'),
        h(
          'button.btn.sm.danger',
          {
            onclick: async () => {
              const cur = s();
              if (!(await HS.confirmDialog({ title: 'Usunąć zrzut ekranu?', text: `${cur.file} zostanie usunięty z dysku.`, confirm: 'Usuń', danger: true }))) return;
              if (await attempt(() => api.gallery.remove(cur.instanceId, cur.file))) {
                shots.splice(i, 1);
                onChange(cur);
                show(i);
              }
            },
          },
          icon('trash'),
          'Usuń',
        ),
        h('button.btn.ghost.sm.icon', { title: 'Zamknij', 'aria-label': 'Zamknij', onclick: close }, icon('close')),
      ),
      h('div.lb-img', { onclick: (e) => e.target.classList.contains('lb-img') && close() }, img, shots.length > 1 ? [h('button.lb-nav.prev', { 'aria-label': 'Poprzedni', onclick: () => show(i - 1) }, icon('chevron-right')), h('button.lb-nav.next', { 'aria-label': 'Następny', onclick: () => show(i + 1) }, icon('chevron-right'))] : null),
    );
    document.body.append(box);
    document.addEventListener('keydown', onKey);
    document.activeElement?.blur?.(); // (the thumbnail behind would keep the keyboard – Enter would open a second viewer on top)
    show(start);
  }

  function render(root) {
    let filter = openFilter && state.instances.some((i) => i.id === openFilter) ? openFilter : '';
    openFilter = null;
    shareInfo = null;
    api.gallery.shareInfo().then((info) => (shareInfo = info), () => (shareInfo = null));
    let shots = [];
    let error = null; // why the pictures could not be listed – that is not „you have none”
    let asked = 0; // the last question: an older answer that comes later belongs to another instance
    let shown = 60;
    const grid = h('div');
    const count = h('span.dim', { style: { whiteSpace: 'nowrap' } });
    const sel = h('select.select.gallery-pick', { 'aria-label': 'Instancja', style: { width: 'auto', minWidth: '220px', maxWidth: '300px' }, onchange: (e) => ((filter = e.target.value), (shown = 60), load()) });
    const clips = HS.clipsUi.mount(grid, count);
    const drawSel = () =>
      clear(
        sel,
        h('option', { value: '' }, 'Wszystkie instancje'),
        state.instances.map((i) => HS.raw(h('option', { value: i.id, selected: i.id === filter }, i.name))),
      );

    function draw() {
      count.textContent = shots.length ? fmt.count(shots.length, 'zrzut', 'zrzuty', 'zrzutów') : '';
      if (error) return clear(grid, h('div.card', HS.empty('warning', 'Nie udało się wczytać zrzutów ekranu', error, h('button.btn', { type: 'button', onclick: () => load() }, icon('refresh'), 'Spróbuj ponownie'))));
      if (!shots.length) {
        return clear(
          grid,
          h('div.card', HS.empty('image', 'Brak zrzutów ekranu', 'W grze naciśnij F2 – zrzut od razu pojawi się tutaj. Możesz go potem skopiować i wkleić np. na Discorda.', state.instance ? h('button.btn', { onclick: () => attempt(() => api.app.openFolder(filter || state.instance.id, 'screenshots')) }, icon('folder'), 'Otwórz folder') : null)),
        );
      }
      clear(
        grid,
        h(
          'div.shots',
          shots.slice(0, shown).map((s, idx) =>
            h(
              'button.shot',
              { title: s.file, onclick: () => viewer(shots, idx, () => draw()) },
              h('img', { src: s.url, alt: '', loading: 'lazy', decoding: 'async' }),
              h('div.meta', HS.raw(h('span.ellipsis', s.instanceName)), h('span', fmt.ago(s.takenAt))),
            ),
          ),
        ),
        shots.length > shown ? h('div', { style: { display: 'flex', justifyContent: 'center', marginTop: '14px' } }, h('button.btn', { onclick: () => ((shown += 60), draw()) }, icon('chevron-down'), `Pokaż więcej (${shots.length - shown})`)) : null,
      );
    }
    async function load() {
      const mine = ++asked;
      clear(grid, h('div.shots', [1, 2, 3, 4, 5, 6].map(() => h('div.skeleton', { style: { aspectRatio: '16/9' } }))));
      let found = [];
      let failed = null;
      try {
        found = await api.gallery.list(filter || null);
      } catch (err) {
        failed = err?.message ?? String(err);
      }
      if (mine !== asked || half !== 'shots') return; // („Wszystkie instancje” takes longer than one: its answer must not lie under that one's name)
      shots = found;
      error = failed;
      draw();
    }

    const mineBtn = h('button.btn.icon', { type: 'button', title: 'Moje zrzuty w galerii', 'aria-label': 'Moje zrzuty w galerii', onclick: (e) => mineDialog(e.currentTarget) }, icon('images'));
    /** The half that is picked: the screenshots, or the clips (which belong to no instance). */
    const open = () => {
      const shot = half === 'shots';
      mineBtn.hidden = sel.hidden = !shot;
      asked += 1;
      return shot ? load() : clips.load();
    };

    clear(
      root,
      h(
        'div.page',
        HS.pageHead({
          icon: 'image',
          title: 'Galeria',
          text: 'Twoje zrzuty ekranu i klipy z gry. Kliknij, aby powiększyć, edytować, skopiować albo usunąć.',
          actions: [
            count,
            HS.seg([{ value: 'shots', label: 'Zrzuty', icon: 'image' }, { value: 'clips', label: 'Klipy', icon: 'video' }], half, (v) => ((half = v), open())),
            mineBtn,
            sel,
            h('button.btn.icon', { title: 'Odśwież', 'aria-label': 'Odśwież', onclick: () => open() }, icon('refresh')),
          ],
        }),
        grid,
      ),
    );
    drawSel();
    open();
    const offs = [bus.calm('instances', drawSel), bus.calm('clips', () => half === 'clips' && clips.load())];
    return () => offs.forEach((f) => f());
  }

  /** Opens the Galeria tab showing the screenshots of one instance. */
  HS.openGallery = (instanceId) => {
    openFilter = instanceId ?? null;
    half = 'shots';
    HS.go('gallery');
  };
  /** …and showing the clips. */
  HS.openClips = () => {
    half = 'clips';
    HS.go('gallery');
  };
  /** The next drawing of the page shows one instance only (the instance's own page draws Galeria inside itself). */
  HS.galleryUi = { only: (instanceId) => (openFilter = instanceId ?? null) };
  HS.views.gallery = { title: 'Galeria', icon: 'image', render };
})();
