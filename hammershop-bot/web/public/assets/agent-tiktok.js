/* Hammer AI – the „TikTok” tab: the official Hammer Launcher account, the queue of videos, and the publish form
   (src/web/tiktok.js). The form follows TikTok's Content Sharing Guidelines: the account it posts to is shown, „Kto może
   oglądać” has no default, comments / Duet / Stitch start off, the commercial-content disclosure and TikTok's
   declarations are there, and nothing is sent without the owner's click. */
(function () {
  'use strict';
  const H = window.HammerAI;
  if (!H) return;
  const { $, el, api, toast, fmtTime } = H;
  const LINKS = {
    music: 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en',
    branded: 'https://www.tiktok.com/legal/page/global/bc-policy/en',
  };
  let data = null;
  let visible = false;
  let timer = null;
  let uploading = false;
  let panel = null; // { id, kind: 'publish' | 'edit', node } – survives the list being drawn again
  let justAdded = null; // the video just uploaded – its publish form opens by itself

  /* ── loading ── */
  function load(light) {
    return api('GET', 'tiktok' + (light ? '?light=1' : ''))
      .then((d) => {
        if (light && data) data.posts = d.posts;
        else data = d;
        render();
        return data;
      })
      .catch((err) => {
        if (!data) {
          $('tt-badge').textContent = 'problem';
          $('tt-badge').className = 'badge bad';
          $('tt-account-body').textContent = err.message;
        }
        throw err;
      })
      .finally(schedule);
  }
  /* While TikTok works on a video (or a planned one is about to go), the tab asks again by itself. */
  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!visible || !data) return;
    const sending = data.posts.some((p) => p.state === 'sending');
    const processing = data.posts.some((p) => p.state === 'processing');
    const soon = data.posts.some((p) => p.state === 'scheduled' && p.due !== null && p.due < 90000);
    if (!sending && !processing && !soon) return;
    timer = setTimeout(() => {
      const ask = processing && !sending ? api('POST', 'tiktok/refresh').then((d) => ((data.posts = d.posts), render())) : load(true);
      Promise.resolve(ask)
        .catch(() => null)
        .finally(schedule);
    }, sending ? 4000 : 9000);
  }

  /* ── drawing ── */
  function render() {
    if (!data) return;
    renderAccount();
    $('tt-new').hidden = !data.ready;
    $('tt-queue-head').hidden = !data.posts.length;
    renderPosts();
    const waiting = data.posts.filter((p) => p.source === 'claude' && p.state === 'draft').length;
    $('count-tiktok').hidden = !waiting;
    $('count-tiktok').textContent = String(waiting);
  }

  function badge(text, kind) {
    $('tt-badge').textContent = text;
    $('tt-badge').className = 'badge' + (kind ? ' ' + kind : '');
  }
  const fact = (label, value, kind) => el('li', { class: kind ? 'f-' + kind : '' }, [el('span', { text: label }), typeof value === 'string' ? el('b', { text: value }) : value]);

  function renderAccount() {
    const box = $('tt-account-body');
    box.textContent = '';
    box.className = 'tt-account';
    const redirect = data.redirect ? el('code', { class: 'code-box', text: data.redirect }) : el('b', { text: 'ustaw PUBLIC_URL w .env' });
    if (!data.ready) {
      badge('brak kluczy', 'warn');
      box.appendChild(el('p', { class: 'muted small', text: 'Wpisz w .env bota TIKTOK_CLIENT_KEY i TIKTOK_CLIENT_SECRET (Client key i Client secret aplikacji z TikTok for Developers – Sandbox ma osobne klucze) i zapisz plik – bot wczyta je sam w kilka sekund, potem kliknij „Odśwież”.' }));
      box.appendChild(el('ul', { class: 'facts' }, [fact('Redirect URI (Login Kit)', redirect), fact('Zakresy', data.scopes.join(', '))]));
      return;
    }
    if (!data.account) {
      badge('niepołączone', 'warn');
      box.appendChild(el('p', { class: 'muted small', text: 'Połącz konto, na które mają trafiać filmy. W Sandboxie to konto musi być dodane w TikTok for Developers jako „Target user”.' }));
      box.appendChild(el('div', { class: 'row' }, [el('a', { class: 'btn primary', id: 'tt-connect', href: '/api/agent/tiktok/connect', text: 'Połącz z TikTokiem' })]));
      box.appendChild(el('ul', { class: 'facts' }, [fact('Redirect URI (Login Kit)', redirect), fact('Zakresy', data.scopes.join(', '))]));
      return;
    }
    const a = data.account;
    badge(data.creatorError ? 'problem' : 'połączone', data.creatorError ? 'bad' : 'ok');
    const disconnect = el('button', { type: 'button', class: 'btn small danger', id: 'tt-disconnect', text: 'Rozłącz' });
    disconnect.addEventListener('click', () => {
      if (!window.confirm('Rozłączyć konto TikTok? Zaplanowane filmy nie wyjdą, dopóki nie połączysz go znowu.')) return;
      disconnect.disabled = true;
      api('POST', 'tiktok/disconnect')
        .then((d) => {
          data = d;
          panel = null;
          render();
          toast('ok', 'Rozłączono konto TikTok.');
        })
        .catch((err) => {
          disconnect.disabled = false;
          toast('bad', err.message);
        });
    });
    box.appendChild(
      el('div', { class: 'row tt-who' }, [
        a.avatar ? el('img', { class: 'tt-avatar', src: a.avatar, alt: '', width: '44', height: '44', referrerpolicy: 'no-referrer' }) : el('span', { class: 'tt-avatar tt-avatar-empty', 'aria-hidden': 'true' }),
        el('div', { class: 'grow' }, [el('b', { id: 'tt-account-name', text: a.name || 'Konto TikTok' }), a.username ? el('span', { class: 'muted small', text: '@' + a.username }) : null, el('span', { class: 'muted small', text: 'połączone ' + fmtTime(a.connectedAt) })]),
        disconnect,
      ]),
    );
    if (a.missing && a.missing.length) box.appendChild(el('p', { class: 'bad-text small', text: 'Brakuje zgód: ' + a.missing.join(', ') + ' – rozłącz, połącz jeszcze raz i zaznacz wszystkie.' }));
    if (data.creatorError) box.appendChild(el('p', { class: 'bad-text small', text: data.creatorError }));
    if (!data.audited) box.appendChild(el('p', { class: 'muted small fine', text: 'Dopóki TikTok nie zatwierdzi aplikacji, konto musi być prywatne, a filmy – „Tylko ja”.' }));
  }

  function meta(p) {
    const bits = [];
    if (p.size) bits.push((p.size / 1048576).toFixed(1).replace('.', ',') + ' MB');
    if (p.seconds) bits.push(Math.round(p.seconds) + ' s');
    bits.push(fmtTime(p.createdAt));
    return bits.join(' · ');
  }
  const BADGES = { published: 'ok', inbox: 'ok', failed: 'bad', scheduled: 'warn', sending: 'warn', processing: 'warn' };
  const PRIVACY = { PUBLIC_TO_EVERYONE: 'Wszyscy', MUTUAL_FOLLOW_FRIENDS: 'Znajomi', FOLLOWER_OF_CREATOR: 'Obserwujący', SELF_ONLY: 'Tylko ja' };
  function settingsText(s) {
    if (!s) return '';
    if (s.mode === 'inbox') return 'Szkic w aplikacji TikTok';
    const on = [s.comment && 'komentarze', s.duet && 'Duet', s.stitch && 'Stitch'].filter(Boolean);
    return [
      'Kto może oglądać: ' + (PRIVACY[s.privacy] || s.privacy),
      on.length ? 'włączone: ' + on.join(', ') : 'komentarze, Duet i Stitch wyłączone',
      s.branded ? 'Płatna współpraca' : s.yourBrand ? 'Treść promocyjna' : '',
      s.aigc ? 'oznaczenie AI' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function renderPosts() {
    const list = $('tt-posts');
    list.textContent = '';
    if (panel && !data.posts.some((p) => p.id === panel.id && (panel.kind === 'edit' ? p.editable : ['draft', 'scheduled', 'failed'].includes(p.state)))) panel = null;
    if (!data.posts.length) {
      if (data.ready) list.appendChild(el('li', { class: 'muted small empty-note', text: 'Kolejka jest pusta – dodaj film powyżej albo poproś Claude Code, żeby go przygotował.' }));
      return;
    }
    data.posts.forEach((p) => list.appendChild(postItem(p)));
  }

  function button(text, cls, onClick) {
    const b = el('button', { type: 'button', class: 'btn small' + (cls ? ' ' + cls : ''), text });
    b.addEventListener('click', () => onClick(b));
    return b;
  }
  function act(b, promise, done) {
    b.disabled = true;
    return promise
      .then((r) => {
        if (done) toast('ok', done);
        return load(true).then(() => r);
      })
      .catch((err) => toast('bad', err.message, 8000))
      .finally(() => (b.disabled = false));
  }

  function postItem(p) {
    const li = el('li', { class: 'tt-post card panel-card', id: 'tt-post-' + p.id, 'data-state': p.state });
    li.appendChild(
      p.video
        ? el('video', { class: 'tt-preview', src: '/api/agent/tiktok/posts/' + p.id + '/video', controls: '', preload: 'metadata', playsinline: '', 'aria-label': 'Podgląd filmu' })
        : el('div', { class: 'tt-preview tt-nofile', text: 'Czeka na plik' }),
    );
    const body = el('div', { class: 'tt-body' });
    body.appendChild(
      el('div', { class: 'row' }, [
        el('span', { class: 'badge ' + (BADGES[p.state] || ''), text: p.stateLabel }),
        p.source === 'claude' ? el('span', { class: 'badge ai', text: 'od Claude Code' }) : null,
        el('span', { class: 'muted small right', text: meta(p) }),
      ]),
    );
    body.appendChild(el('p', { class: 'tt-caption', text: p.caption || '(bez opisu)' }));
    if (p.note) body.appendChild(el('p', { class: 'muted small', text: 'Notatka Claude Code: ' + p.note }));
    if (Number.isInteger(p.coverMs)) body.appendChild(el('p', { class: 'muted small', text: '🖼️ Okładka: klatka filmu z ' + (p.coverMs / 1000).toFixed(1).replace('.', ',') + ' s – TikTok pokaże ją jako zdjęcie filmu (przy „Opublikuj od razu”; w szkicu w aplikacji wybierasz okładkę sam).' }));
    const line = (text, cls) => body.appendChild(el('p', { class: cls || 'muted small', text }));
    if (p.state === 'scheduled') line('Wyjdzie ' + whenText(p.at) + ' (' + inText(p.at) + ')', 'tt-when small');
    if (p.state === 'sending') line('Wysyłam film do TikToka…');
    if (p.state === 'processing') line('TikTok przetwarza film – na profilu pojawi się za kilka minut.');
    if (p.state === 'inbox') line('Film czeka w skrzynce aplikacji TikTok – otwórz powiadomienie w TikToku i dokończ publikację.');
    if (p.state === 'published') {
      line('Opublikowano ' + fmtTime(p.publishedAt) + '. Opis i ustawienia opublikowanego filmu zmienisz w aplikacji TikTok.');
      const user = data.account && data.account.username;
      if (user && p.postIds.length) body.appendChild(el('a', { class: 'small', href: 'https://www.tiktok.com/@' + encodeURIComponent(user) + '/video/' + encodeURIComponent(p.postIds[0]), target: '_blank', rel: 'noopener', text: 'Zobacz na TikToku →' }));
    }
    if (p.state === 'failed' && p.error) body.appendChild(el('p', { class: 'bad-text small', text: p.error }));
    if (p.settings && p.state !== 'draft') line(settingsText(p.settings), 'muted small fine');

    const actions = el('div', { class: 'tt-actions' });
    const canPublish = ['draft', 'scheduled', 'failed'].includes(p.state);
    if (canPublish) actions.appendChild(button(p.state === 'scheduled' ? 'Zmień godzinę…' : p.state === 'failed' ? 'Spróbuj ponownie…' : 'Publikuj…', 'primary', (b) => openPublish(p, b)));
    if (p.editable && p.state !== 'upload') actions.appendChild(button('Edytuj opis', '', () => openEdit(p)));
    if (p.state === 'scheduled') actions.appendChild(button('Anuluj plan', '', (b) => act(b, api('POST', 'tiktok/posts/' + p.id + '/cancel'), 'Plan anulowany – film wrócił do kolejki.')));
    if (p.state === 'processing') actions.appendChild(button('Sprawdź teraz', '', (b) => act(b, api('POST', 'tiktok/refresh'))));
    if (!['sending', 'processing'].includes(p.state)) {
      actions.appendChild(
        button(['published', 'inbox'].includes(p.state) ? 'Usuń z listy' : 'Usuń', 'danger', (b) => {
          if (!window.confirm(['published', 'inbox'].includes(p.state) ? 'Usunąć film z tej listy? Na TikToku zostaje.' : 'Usunąć ten film z kolejki?')) return;
          act(b, api('DELETE', 'tiktok/posts/' + p.id), 'Usunięto.');
        }),
      );
    }
    body.appendChild(actions);
    li.appendChild(body);
    if (panel && panel.id === p.id) li.appendChild(panel.node);
    return li;
  }

  function closePanel() {
    panel = null;
    render();
  }

  /* ── the caption ── */
  function openEdit(p) {
    const text = el('textarea', { rows: '4', maxlength: String(data.limits.caption), 'aria-label': 'Opis filmu' });
    text.value = p.caption;
    const save = button('Zapisz', 'primary', (b) =>
      act(b, api('PATCH', 'tiktok/posts/' + p.id, { caption: text.value }), 'Opis zapisany.').then(() => {
        if (panel && panel.kind === 'edit') closePanel();
      }),
    );
    const node = el('div', { class: 'tt-panel' }, [text, el('div', { class: 'row' }, [el('span', { class: 'grow' }), button('Anuluj', '', closePanel), save])]);
    panel = { id: p.id, kind: 'edit', node };
    render();
    text.focus();
  }

  /* ── the publish form ── */
  function openPublish(p, b) {
    if (!data.account) return toast('bad', 'Najpierw połącz konto TikTok (u góry).', 6000);
    b.disabled = true;
    // TikTok asks for the account's current settings each time the form opens
    load()
      .then(() => {
        const post = data.posts.find((x) => x.id === p.id);
        if (!post) return;
        if (!data.creator) return toast('bad', data.creatorError || 'TikTok nie odpowiada – spróbuj za chwilę.', 8000);
        panel = { id: post.id, kind: 'publish', node: publishForm(post) };
        render();
        const first = panel.node.querySelector('select, textarea');
        if (first) first.focus();
      })
      .catch((err) => toast('bad', err.message, 8000))
      .finally(() => (b.disabled = false));
  }

  function check(label, opts) {
    const input = el('input', { type: 'checkbox' });
    if (opts && opts.off) input.disabled = true;
    const node = el('label', { class: 'check' + (opts && opts.off ? ' off' : '') }, [input, el('span', {}, [].concat(label, opts && opts.hint ? el('span', { class: 'muted small tt-hint', text: ' ' + opts.hint }) : []))]);
    return { node, input };
  }
  function radio(name, value, label, checked) {
    const input = el('input', { type: 'radio', name, value });
    input.checked = Boolean(checked);
    return { node: el('label', { class: 'check' }, [input, el('span', {}, [].concat(label))]), input };
  }
  function link(href, text) {
    return el('a', { href, target: '_blank', rel: 'noopener', text });
  }
  /* ── Polish time: a plan is a day and an hour in Poland, whatever zone the computer's clock is in ── */
  const pad = (n) => String(n).padStart(2, '0');
  const WALL = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const DAY_NAME = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  /** ms → { year, month, day, hour, minute } on a Polish clock */
  function wall(ms) {
    const o = {};
    WALL.formatToParts(new Date(ms)).forEach((x) => {
      if (x.type !== 'literal') o[x.type] = Number(x.value);
    });
    return o;
  }
  const dayKey = (ms) => {
    const w = wall(ms);
    return w.year + '-' + pad(w.month) + '-' + pad(w.day);
  };
  const addDays = (key, n) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  /** 'YYYY-MM-DD' + hour + minute in Poland → ms (summer and winter time included) */
  function polish(key, hour, minute) {
    const [y, m, d] = key.split('-').map(Number);
    const target = Date.UTC(y, m - 1, d, hour, minute);
    let ms = target;
    for (let i = 0; i < 3; i++) {
      const w = wall(ms);
      ms = target - (Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) - ms);
    }
    return ms;
  }
  function dayLabel(key) {
    const today = dayKey(Date.now());
    const [y, m, d] = key.split('-').map(Number);
    const name = DAY_NAME.format(new Date(Date.UTC(y, m - 1, d)));
    return key === today ? 'dziś – ' + name : key === addDays(today, 1) ? 'jutro – ' + name : name;
  }
  /** „jutro – niedziela, 7 grudnia o 20:00” */
  function whenText(ms) {
    const w = wall(ms);
    return dayLabel(dayKey(ms)) + ' o ' + pad(w.hour) + ':' + pad(w.minute);
  }
  /** „za 23 godz. 52 min” */
  function inText(ms) {
    const min = Math.max(0, Math.round((ms - Date.now()) / 60000));
    if (min < 1) return 'za chwilę';
    if (min < 60) return 'za ' + min + ' min';
    const h = Math.floor(min / 60);
    if (h < 48) return 'za ' + h + ' godz.' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
    return 'za ' + Math.round(h / 24) + ' dni';
  }

  function publishForm(p) {
    const c = data.creator;
    const id = p.id;
    const form = el('form', { class: 'tt-panel tt-publish', novalidate: '' });

    form.appendChild(
      el('div', { class: 'tt-who' }, [
        c.avatar ? el('img', { class: 'tt-avatar', src: c.avatar, alt: '', width: '36', height: '36', referrerpolicy: 'no-referrer' }) : null,
        el('div', {}, [el('span', { class: 'muted small', text: 'Publikujesz na koncie' }), el('b', { text: (c.nickname || data.account.name || 'TikTok') + (c.username ? ' (@' + c.username + ')' : '') })]),
      ]),
    );
    const tooLong = Boolean(c.maxSeconds && p.seconds && p.seconds > c.maxSeconds);
    if (tooLong) form.appendChild(el('p', { class: 'bad-text small', text: 'Ten film trwa ' + Math.round(p.seconds) + ' s, a to konto może publikować najwyżej ' + c.maxSeconds + ' s – skróć go.' }));

    const caption = el('textarea', { rows: '3', maxlength: String(data.limits.caption), name: 'caption' });
    caption.value = p.caption;
    form.appendChild(el('label', { class: 'pf' }, [el('span', { class: 'pf-label', text: 'Opis' }), caption]));

    // how: straight to the profile (video.publish) or to the TikTok app's inbox as a draft (video.upload)
    const direct = radio('tt-mode-' + id, 'direct', [el('b', { text: 'Opublikuj na profilu' }), el('span', { class: 'muted small', text: ' – od razu albo o wybranej godzinie' })], true);
    const inbox = radio('tt-mode-' + id, 'inbox', [el('b', { text: 'Wyślij jako szkic do aplikacji TikTok' }), el('span', { class: 'muted small', text: ' – dokończysz publikację w aplikacji' })]);
    form.appendChild(el('fieldset', {}, [el('legend', { text: 'Jak' }), direct.node, inbox.node]));

    // when: now, or a day and an hour in Polish time – quick picks for the usual hours
    const now = radio('tt-when-' + id, 'now', [el('b', { text: 'Teraz' }), el('span', { class: 'muted small', text: ' – zaraz po kliknięciu' })], !p.at);
    const later = radio('tt-when-' + id, 'later', [el('b', { text: 'Zaplanuj' }), el('span', { class: 'muted small', text: ' – wybierz dzień i godzinę (czas polski)' })], Boolean(p.at));
    const daySel = el('select', { name: 'day', 'aria-label': 'Dzień' });
    const today = dayKey(Date.now());
    for (let i = 0; i <= 60; i++) {
      const key = addDays(today, i);
      daySel.appendChild(el('option', { value: key, text: dayLabel(key) }));
    }
    const hourSel = el('select', { name: 'hour', 'aria-label': 'Godzina' });
    for (let h = 0; h < 24; h++) hourSel.appendChild(el('option', { value: String(h), text: pad(h) }));
    const minSel = el('select', { name: 'minute', 'aria-label': 'Minuta' });
    for (let m = 0; m < 60; m += 5) minSel.appendChild(el('option', { value: String(m), text: pad(m) }));
    function setWhen(ms) {
      const w = wall(ms);
      const key = dayKey(ms);
      if (!Array.prototype.some.call(daySel.options, (o) => o.value === key)) daySel.appendChild(el('option', { value: key, text: dayLabel(key) }));
      daySel.value = key;
      hourSel.value = String(w.hour);
      if (!Array.prototype.some.call(minSel.options, (o) => o.value === String(w.minute))) minSel.appendChild(el('option', { value: String(w.minute), text: pad(w.minute) }));
      minSel.value = String(w.minute);
    }
    // the next full hour (at least half an hour away), or the planned time
    const soon = Date.now() + 90 * 60000;
    setWhen(p.at || polish(dayKey(soon), wall(soon).hour, 0));
    const picks = el('div', { class: 'tt-picks', role: 'group', 'aria-label': 'Szybki wybór godziny' });
    const pick = (label, ms) => {
      if (!(ms > Date.now() + 2 * 60000)) return;
      const b = el('button', { type: 'button', class: 'chip', text: label });
      b.addEventListener('click', () => {
        later.input.checked = true;
        setWhen(ms);
        sync();
      });
      picks.appendChild(b);
    };
    const hourOn = (key, h) => polish(key, h, 0);
    const inHour = Date.now() + 60 * 60000;
    pick('Za godzinę', inHour - (inHour % (5 * 60000)) + 5 * 60000);
    pick('Dziś 18:00', hourOn(today, 18));
    pick('Dziś 20:00', hourOn(today, 20));
    pick('Jutro 16:00', hourOn(addDays(today, 1), 16));
    pick('Jutro 18:00', hourOn(addDays(today, 1), 18));
    pick('Jutro 20:00', hourOn(addDays(today, 1), 20));
    const whenNote = el('p', { class: 'tt-when-note' });
    const laterBox = el('div', { class: 'tt-later' }, [
      el('div', { class: 'tt-when-row' }, [el('label', { class: 'pf tt-day' }, [el('span', { class: 'pf-label', text: 'Dzień' }), daySel]), el('label', { class: 'pf' }, [el('span', { class: 'pf-label', text: 'Godzina' }), el('span', { class: 'tt-clock' }, [hourSel, el('b', { text: ':' }), minSel])])]),
      whenNote,
    ]);
    laterBox.addEventListener('change', () => (later.input.checked = true));
    form.appendChild(el('fieldset', { class: 'tt-when' }, [el('legend', { text: 'Kiedy' }), now.node, later.node, picks, laterBox]));

    // who can watch – no default: the owner picks
    const privacy = el('select', { name: 'privacy', required: '' });
    const none = el('option', { value: '', text: '— wybierz —' });
    none.disabled = true;
    privacy.appendChild(none);
    c.privacyLabels.forEach((o) => privacy.appendChild(el('option', { value: o.id, text: o.label })));
    privacy.value = '';
    none.selected = true;
    const privacyHint = el('span', { class: 'muted small', text: data.audited ? '' : 'Dopóki TikTok nie zatwierdzi aplikacji, wybierz „Tylko ja” (konto musi być prywatne).' });
    const privacyBox = el('label', { class: 'pf' }, [el('span', { class: 'pf-label', text: 'Kto może oglądać ten film' }), privacy, privacyHint]);

    // comments / Duet / Stitch – all off at the start; off for good where the account has switched them off
    const comment = check('Pozwól komentować', { off: c.commentOff, hint: c.commentOff ? '(wyłączone w ustawieniach konta TikTok)' : '' });
    const duet = check('Pozwól na Duet', { off: c.duetOff, hint: c.duetOff ? '(wyłączone w ustawieniach konta TikTok)' : '' });
    const stitch = check('Pozwól na Stitch', { off: c.stitchOff, hint: c.stitchOff ? '(wyłączone w ustawieniach konta TikTok)' : '' });
    const interactions = el('fieldset', {}, [el('legend', { text: 'Użytkownicy mogą' }), comment.node, duet.node, stitch.node]);

    // commercial content
    const disclose = check([el('b', { text: 'Ujawnij treści komercyjne' }), el('span', { class: 'muted small', text: ' – film promuje Ciebie, markę, produkt albo usługę' })]);
    const yourBrand = check([el('b', { text: 'Twoja marka' }), el('span', { class: 'muted small', text: ' – promujesz siebie albo własną firmę' })]);
    const branded = check([el('b', { text: 'Treści sponsorowane' }), el('span', { class: 'muted small', text: ' – promujesz inną markę albo osobę (płatna współpraca)' })]);
    const labelNote = el('p', { class: 'tt-label-note' });
    const discloseHint = el('p', { class: 'bad-text small' });
    const sub = el('div', { class: 'tt-sub' }, [yourBrand.node, branded.node, labelNote, discloseHint]);
    sub.hidden = true;
    const commercial = el('fieldset', {}, [el('legend', { text: 'Treści komercyjne' }), disclose.node, sub]);

    const aigc = check([el('b', { text: 'Treść wygenerowana przez AI' }), el('span', { class: 'muted small', text: ' – TikTok doda oznaczenie' })]);
    const directBox = el('div', { class: 'tt-direct' }, [privacyBox, interactions, commercial, el('fieldset', {}, [el('legend', { text: 'Oznaczenia' }), aigc.node])]);
    form.appendChild(directBox);

    const inboxNote = el('p', { class: 'muted small', text: 'Film trafi do skrzynki w aplikacji TikTok (przyjdzie powiadomienie) – tam wybierzesz ustawienia i opublikujesz.' });
    const declare = el('p', { class: 'tt-declare' });
    const error = el('p', { class: 'bad-text small', role: 'alert' });
    error.hidden = true;
    const submit = el('button', { type: 'submit', class: 'btn primary' });
    const cancel = button('Anuluj', '', closePanel);
    form.appendChild(inboxNote);
    form.appendChild(declare);
    form.appendChild(error);
    form.appendChild(el('div', { class: 'row' }, [el('span', { class: 'grow' }), cancel, submit]));

    function state() {
      const mode = inbox.input.checked ? 'inbox' : 'direct';
      const isBranded = disclose.input.checked && branded.input.checked;
      const isOwn = disclose.input.checked && yourBrand.input.checked;
      const self = Array.prototype.find.call(privacy.options, (o) => o.value === 'SELF_ONLY');
      if (self) {
        self.disabled = isBranded;
        self.textContent = isBranded ? 'Tylko ja (niedostępne dla treści sponsorowanych)' : PRIVACY.SELF_ONLY;
      }
      const whenAt = later.input.checked ? polish(daySel.value, Number(hourSel.value), Number(minSel.value)) : null;
      let problem = '';
      if (tooLong) problem = 'Film jest za długi dla tego konta.';
      else if (mode === 'direct' && !privacy.value) problem = 'Wybierz, kto może oglądać film.';
      else if (mode === 'direct' && isBranded && privacy.value === 'SELF_ONLY') problem = 'Treści sponsorowanej nie można ustawić jako „Tylko ja” – wybierz inne ustawienie.';
      else if (mode === 'direct' && disclose.input.checked && !isOwn && !isBranded) problem = 'Zaznacz, czy film promuje Ciebie, kogoś innego, czy oba.';
      else if (later.input.checked && !(whenAt > Date.now() + 60000)) problem = 'Wybierz godzinę w przyszłości.';
      else if (later.input.checked && whenAt > Date.now() + 60 * 86400000) problem = 'Zaplanuj najwyżej 60 dni naprzód.';
      return { mode, isBranded, isOwn, whenAt, problem };
    }
    function sync() {
      const s = state();
      directBox.hidden = s.mode === 'inbox';
      inboxNote.hidden = s.mode !== 'inbox';
      sub.hidden = !disclose.input.checked;
      laterBox.hidden = !later.input.checked;
      whenNote.textContent = s.whenAt ? (s.mode === 'inbox' ? 'Szkic trafi do aplikacji: ' : 'Film wyjdzie: ') + whenText(s.whenAt) + ' (' + inText(s.whenAt) + ').' + (s.mode === 'inbox' ? '' : ' Serwer zaczyna wysyłać minutę wcześniej, żeby TikTok zdążył go przetworzyć.') : '';
      labelNote.textContent = s.isBranded ? 'Film dostanie oznaczenie „Płatna współpraca” (Paid partnership).' : s.isOwn ? 'Film dostanie oznaczenie „Treść promocyjna” (Promotional content).' : '';
      labelNote.hidden = !labelNote.textContent;
      discloseHint.textContent = disclose.input.checked && !s.isOwn && !s.isBranded ? 'Zaznacz, czy film promuje Ciebie, kogoś innego, czy oba.' : '';
      discloseHint.hidden = !discloseHint.textContent;
      declare.textContent = '';
      if (s.mode === 'direct') {
        declare.appendChild(document.createTextNode('Publikując, akceptujesz '));
        if (s.isBranded) {
          declare.appendChild(link(LINKS.branded, 'Politykę treści markowych'));
          declare.appendChild(document.createTextNode(' i '));
        }
        declare.appendChild(link(LINKS.music, 'Potwierdzenie korzystania z muzyki'));
        declare.appendChild(document.createTextNode(' TikToka.'));
      }
      declare.hidden = s.mode !== 'direct';
      const hm = s.whenAt ? pad(wall(s.whenAt).hour) + ':' + pad(wall(s.whenAt).minute) : '';
      submit.textContent = s.mode === 'inbox' ? (later.input.checked ? 'Zaplanuj wysłanie do aplikacji' : 'Wyślij do aplikacji TikTok') : later.input.checked ? 'Zaplanuj na ' + hm : 'Publikuj';
      submit.disabled = Boolean(s.problem);
      submit.title = s.problem;
      return s;
    }
    form.addEventListener('change', sync);
    form.addEventListener('input', sync);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const s = sync();
      if (s.problem) {
        error.textContent = s.problem;
        error.hidden = false;
        return;
      }
      error.hidden = true;
      submit.disabled = true;
      cancel.disabled = true;
      const body = {
        mode: s.mode,
        caption: caption.value,
        at: s.whenAt,
        ...(s.mode === 'direct' && {
          privacy: privacy.value,
          comment: comment.input.checked,
          duet: duet.input.checked,
          stitch: stitch.input.checked,
          disclose: disclose.input.checked,
          yourBrand: yourBrand.input.checked,
          branded: branded.input.checked,
          aigc: aigc.input.checked,
        }),
      };
      api('POST', 'tiktok/posts/' + id + '/publish', body)
        .then((r) => {
          panel = null;
          const post = r.post;
          toast(
            'ok',
            post.state === 'scheduled'
              ? 'Zaplanowano: ' + whenText(post.at) + ' (' + inText(post.at) + ').'
              : s.mode === 'inbox'
                ? 'Wysyłam do aplikacji TikTok – za chwilę przyjdzie powiadomienie w TikToku, tam dokończysz publikację.'
                : 'Wysyłam do TikToka – przetworzenie filmu może potrwać kilka minut, zanim pojawi się na profilu.',
            8000,
          );
          return load(true);
        })
        .catch((err) => {
          error.textContent = err.message;
          error.hidden = false;
          submit.disabled = false;
          cancel.disabled = false;
        });
    });
    sync();
    return form;
  }

  /* ── a new video: the file in pieces (each request stays small), resumed where the server is ── */
  function setProgress(part) {
    const bar = $('tt-progress');
    bar.hidden = false;
    bar.value = Math.max(0, Math.min(100, Math.round(part * 100)));
    $('tt-upload-note').textContent = 'Wysyłam plik… ' + bar.value + '%';
  }
  function upload(id, file) {
    const piece = (data && data.limits && data.limits.piece) || 16 * 1048576;
    let tries = 0;
    return new Promise((resolve, reject) => {
      function send(offset) {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', '/api/agent/tiktok/posts/' + id + '/video?offset=' + offset + '&total=' + file.size);
        const headers = H.headers();
        Object.keys(headers).forEach((k) => xhr.setRequestHeader(k, headers[k]));
        xhr.setRequestHeader('content-type', 'application/octet-stream');
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) setProgress((offset + ev.loaded) / file.size);
        };
        xhr.onload = () => {
          let d = {};
          try {
            d = JSON.parse(xhr.responseText || '{}');
          } catch (e) {
            /* not JSON */
          }
          if (xhr.status === 200) {
            setProgress(d.offset / file.size);
            return d.done ? resolve(d) : send(d.offset);
          }
          if (xhr.status === 409 && typeof d.offset === 'number' && tries++ < 5) return send(d.offset);
          reject(new Error(d.error || 'Wysyłanie pliku się nie udało (' + xhr.status + ').'));
        };
        xhr.onerror = () => {
          // the connection broke – ask again from the same place; the server answers with how far it got
          if (tries++ < 5) return setTimeout(() => send(offset), 2000);
          reject(new Error('Połączenie się urwało – spróbuj jeszcze raz.'));
        };
        xhr.send(file.slice(offset, Math.min(file.size, offset + piece)));
      }
      send(0);
    });
  }
  function wireUpload() {
    const form = $('tt-upload-form');
    const caption = $('tt-caption');
    const count = () => ($('tt-caption-count').textContent = '(' + Array.from(caption.value).length + '/' + caption.maxLength + ')');
    caption.addEventListener('input', count);
    count();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (uploading) return;
      const file = $('tt-file').files[0];
      if (!file) return toast('bad', 'Wybierz plik filmu.');
      if (!/\.(mp4|mov)$/i.test(file.name)) return toast('bad', 'Wyślij film MP4 albo MOV.');
      const max = data && data.limits ? data.limits.maxMb : 500;
      if (file.size > max * 1048576) return toast('bad', 'Film może mieć najwyżej ' + max + ' MB.');
      uploading = true;
      $('tt-upload-btn').disabled = true;
      setProgress(0);
      let id = null;
      api('POST', 'tiktok/posts', { caption: caption.value, name: file.name })
        .then((r) => {
          id = r.post.id;
          return upload(id, file);
        })
        .then(() => {
          form.reset();
          count();
          toast('ok', 'Film jest w kolejce – wybierz, kiedy ma wyjść.', 6000);
          justAdded = id;
        })
        .catch((err) => {
          toast('bad', err.message, 9000);
          if (id) api('DELETE', 'tiktok/posts/' + id).catch(() => null); // no half-sent video left in the queue
        })
        .finally(() => {
          uploading = false;
          $('tt-upload-btn').disabled = false;
          $('tt-progress').hidden = true;
          $('tt-upload-note').textContent = 'Film trafi do kolejki – opublikujesz go dopiero po wybraniu ustawień.';
          load(true)
            .then(() => {
              const post = justAdded && data.posts.find((x) => x.id === justAdded);
              justAdded = null;
              if (post && post.state === 'draft' && data.account) openPublish(post, { disabled: false }); // straight to „Kiedy”
            })
            .catch(() => null);
        });
    });
    $('tt-refresh').addEventListener('click', (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      load()
        .catch((err) => toast('bad', err.message))
        .finally(() => (b.disabled = false));
    });
  }

  /* ── the tab opens / closes (agent.js) ── */
  function open() {
    visible = true;
    load().catch(() => null);
  }
  function close() {
    visible = false;
    clearTimeout(timer);
    timer = null;
  }
  window.HammerTikTok = { open, close };
  wireUpload();

  // back from TikTok's sign-in: /agent?tiktok=connected#tiktok (or =error&message=…)
  const q = new URLSearchParams(location.search);
  if (q.get('tiktok')) {
    if (q.get('tiktok') === 'connected') toast('ok', 'Połączono konto TikTok.', 6000);
    else toast('bad', q.get('message') || 'Nie udało się połączyć z TikTokiem.', 10000);
    try {
      history.replaceState(null, '', location.pathname + location.hash);
    } catch (e) {
      /* fine */
    }
  }
  if (!$('deck-tiktok').hidden) open();
})();
