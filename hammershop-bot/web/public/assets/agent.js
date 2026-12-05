/* Hammer AI – the owner's page /agent: the conversation (with voice), the project live, and tasks for Claude Code. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.keys(props || {}).forEach((k) => {
      if (k === 'class') node.className = props[k];
      else if (k === 'text') node.textContent = props[k];
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), props[k]);
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach((c) => {
      if (c !== null && c !== undefined && c !== false) node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return node;
  }
  function api(method, route, body) {
    const options = { method, credentials: 'same-origin', headers: { accept: 'application/json' } };
    if (body !== undefined) {
      options.headers['content-type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch('/api/agent/' + route, options).then((res) =>
      res
        .json()
        .catch(() => ({}))
        .then((data) => {
          if (!res.ok) throw Object.assign(new Error(data.error || 'Coś poszło nie tak. Spróbuj ponownie.'), { status: res.status });
          return data;
        }),
    );
  }
  const store = {
    get(k) {
      try {
        return localStorage.getItem('hammer-ai:' + k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('hammer-ai:' + k, v);
      } catch (e) {
        /* private window – only for this visit */
      }
    },
  };
  function toast(kind, text, ms) {
    const t = el('div', { class: 'toast ' + kind, role: 'status', text });
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), ms || 5000);
  }
  const fmtTime = (ms) => (ms ? new Date(ms).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  function ago(ms) {
    if (!ms) return '';
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'przed chwilą';
    if (m < 60) return m + ' min temu';
    const h = Math.round(m / 60);
    if (h < 48) return h + ' h temu';
    return Math.round(h / 24) + ' dni temu';
  }

  /* ── the core ── */
  const STATES = { idle: 'Gotowy', thinking: 'Myślę…', listening: 'Słucham…', speaking: 'Mówię…', error: 'Problem' };
  function core(state, sub) {
    $('core').dataset.state = state;
    $('core-state').textContent = STATES[state] || state;
    if (sub !== undefined) $('core-sub').textContent = sub;
  }
  let subtitle = 'Hammer AI';

  /* ── text: **bold**, „- ” lists, paragraphs – built as nodes, never as HTML ── */
  function inline(text) {
    const frag = document.createDocumentFragment();
    String(text)
      .split(/(\*\*[^*]+\*\*)/g)
      .forEach((part) => {
        if (/^\*\*[^*]+\*\*$/.test(part)) frag.appendChild(el('b', { text: part.slice(2, -2) }));
        else if (part) frag.appendChild(document.createTextNode(part));
      });
    return frag;
  }
  function rich(text) {
    const box = document.createDocumentFragment();
    let list = null;
    String(text || '')
      .split('\n')
      .forEach((line) => {
        const item = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(line);
        if (item) {
          if (!list) box.appendChild((list = el('ul')));
          list.appendChild(el('li', {}, [inline(item[1])]));
          return;
        }
        list = null;
        if (line.trim()) box.appendChild(el('p', {}, [inline(line)]));
      });
    return box;
  }
  const plain = (text) => String(text || '').replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/gm, '').replace(/\s+/g, ' ').trim();

  /* ── voice ── */
  let voiceOn = store.get('voice') === '1';
  function setVoice(on) {
    voiceOn = on;
    store.set('voice', on ? '1' : '0');
    $('voice').setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!on && window.speechSynthesis) window.speechSynthesis.cancel();
  }
  function speak(text) {
    if (!voiceOn || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(plain(text).slice(0, 1200));
    u.lang = 'pl-PL';
    const pl = window.speechSynthesis.getVoices().find((v) => /^pl/i.test(v.lang));
    if (pl) u.voice = pl;
    u.onstart = () => core('speaking');
    u.onend = u.onerror = () => core('idle');
    window.speechSynthesis.speak(u);
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let listening = null;
  function listen() {
    if (listening) {
      listening.stop();
      return;
    }
    const r = new Recognition();
    r.lang = 'pl-PL';
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finalText = '';
    r.onstart = () => {
      listening = r;
      $('mic').classList.add('on');
      core('listening');
    };
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      $('ask').value = (finalText + interim).trim();
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('bad', 'Przeglądarka nie pozwoliła na mikrofon – zezwól na niego przy adresie strony.');
      else if (e.error !== 'no-speech' && e.error !== 'aborted') toast('bad', 'Rozpoznawanie mowy nie zadziałało (' + e.error + ').');
    };
    r.onend = () => {
      listening = null;
      $('mic').classList.remove('on');
      core('idle');
      if (finalText.trim()) ask(finalText.trim());
    };
    try {
      r.start();
    } catch (e) {
      toast('bad', 'Nie udało się włączyć mikrofonu.');
    }
  }

  /* ── the conversation ── */
  let messages = [];
  let busy = false;
  function draftCard(text) {
    const area = el('textarea', { rows: '3', maxlength: '2000', 'aria-label': 'Treść zadania dla Claude Code' });
    area.value = text;
    const send = el('button', {
      type: 'button',
      class: 'btn small primary',
      text: 'Wyślij do Claude Code',
      onclick: () => {
        send.disabled = true;
        createTask(area.value)
          .then(() => {
            card.replaceChildren(el('b', { text: 'Wysłane do Claude Code' }), el('p', { class: 'small', text: area.value }));
          })
          .catch(() => (send.disabled = false));
      },
    });
    const card = el('div', { class: 'draft' }, [el('b', { text: 'Szkic zadania dla Claude Code' }), area, el('div', { class: 'row' }, [send, el('span', { class: 'muted small', text: 'Możesz go najpierw poprawić.' })])]);
    return card;
  }
  let meName = '';
  /** An empty conversation: a short morning report instead of a blank box. */
  function welcome() {
    const hour = new Date().getHours();
    const hello = (hour < 5 ? 'Dobranoc' : hour < 18 ? 'Dzień dobry' : 'Dobry wieczór') + (meName ? ', ' + meName.split(' ')[0] : '') + '.';
    const lines = [];
    const live = lastLive;
    if (live && live.premiere) {
      const p = live.premiere;
      const when = countdown(p);
      if (p.locked) lines.push('Premiera ' + (when || p.label || '') + ' – pobieranie czeka na start. Gdy będziesz gotowy, napisz „startujemy”.');
      else if (p.openedAt) lines.push('Premiera wystartowała ' + fmtTime(p.openedAt) + ' – pobieranie jest otwarte.');
      const missing = (live.checklist || []).filter((c) => c.ok === false).map((c) => c.label);
      if (missing.length) lines.push('Do zrobienia: ' + missing.join('; ') + '.');
    }
    if (live && live.services) lines.push(live.services.overall === 'ok' ? 'Usługi działają.' : live.services.overall === 'down' ? 'Uwaga: któraś usługa ma awarię.' : 'Status usług: ' + (live.services.overall || 'sprawdzam') + '.');
    if (live && live.reports) lines.push(live.reports.total ? 'Zgłoszenia graczy (24 h): ' + live.reports.total + '.' : 'Gracze nic nie zgłaszali przez ostatnią dobę.');
    return el('li', { class: 'msg ai welcome' }, [el('p', {}, [el('strong', { text: hello })]), ...lines.map((t) => el('p', { text: t })), el('p', { class: 'muted small', text: 'Zapytaj o cokolwiek w projekcie albo wybierz temat poniżej. Klawisz / ustawia kursor w polu.' })]);
  }
  function renderChat() {
    const list = $('chat');
    list.replaceChildren();
    if (!messages.length && !busy) list.appendChild(welcome());
    messages.forEach((m) => {
      const li = el('li', { class: 'msg ' + (m.role === 'owner' ? 'owner' : 'ai') + (m.error ? ' error' : '') }, [rich(m.text)]);
      if (m.at) li.appendChild(el('span', { class: 'meta', text: fmtTime(m.at) }));
      (m.drafts || []).forEach((d) => li.appendChild(draftCard(d)));
      (m.actions || []).forEach((a, i) => li.appendChild(a.kind === 'panel' ? panelCard(a, m.id, i) : a.kind === 'bot' ? botCard(a, m.id, i) : actionCard(a)));
      list.appendChild(li);
    });
    if (busy) list.appendChild(el('li', { class: 'msg ai' }, [el('span', { class: 'typing', 'aria-label': 'Hammer AI pisze' }, [el('i'), el('i'), el('i')])]));
    list.scrollTop = list.scrollHeight;
  }
  function ask(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true;
    $('send').disabled = true;
    $('ask').value = '';
    messages.push({ role: 'owner', text, at: Date.now() });
    renderChat();
    core('thinking');
    api('POST', 'chat', { text })
      .then((data) => {
        messages = data.messages || messages;
        busy = false;
        renderChat();
        core('idle');
        if (data.answer) speak(data.answer.text);
      })
      .catch((err) => {
        busy = false;
        messages.push({ role: 'ai', text: err.message, error: true, at: Date.now() });
        renderChat();
        core('error');
        setTimeout(() => core('idle'), 4000);
      })
      .finally(() => {
        $('send').disabled = false;
      });
  }

  /* ── „Premiera”: the switch for launch day – the AI only prepares the button, the owner clicks and confirms ── */
  let lastLive = null;
  const CHECK = { true: '✓', false: '✕', null: '•' };
  function daysTo(date) {
    if (!date) return null;
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = date.split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - today) / 86400000);
  }
  function countdown(p) {
    const days = daysTo(p.date);
    if (days === null) return '';
    if (days > 1) return 'za ' + days + ' dni';
    const at = p.time ? ' o ' + p.time : '';
    if (days === 1) return 'jutro' + at;
    if (days === 0) return 'dziś' + at;
    return '';
  }
  /** The form for „Startujemy”: the announcement (editable, can be switched off) and the big button. */
  function startForm(onDone) {
    const live = lastLive || {};
    const d = live.draft || { title: '', text: '', buttonLabel: '', buttonUrl: '' };
    const p = live.premiere || {};
    const on = el('input', { type: 'checkbox', id: 'ann-on-' + Math.random().toString(36).slice(2) });
    on.checked = true;
    const title = el('input', { type: 'text', maxlength: '120', 'aria-label': 'Tytuł ogłoszenia' });
    title.value = d.title;
    const text = el('textarea', { rows: '7', maxlength: '3500', 'aria-label': 'Treść ogłoszenia' });
    text.value = d.text;
    const ping = el('select', { 'aria-label': 'Kogo powiadomić' }, [
      el('option', { value: 'everyone', text: '@everyone' + (live.members ? ' (' + live.members + ' osób)' : '') }),
      el('option', { value: 'role', text: 'rola 📢 Ogłoszenia' }),
      el('option', { value: 'none', text: 'bez pingu' }),
    ]);
    const fields = el('div', { class: 'ann-fields' }, [title, text, el('label', { class: 'small row' }, [el('span', { text: 'Powiadom:' }), ping])]);
    on.addEventListener('change', () => (fields.hidden = !on.checked));
    const go = el('button', { type: 'button', class: 'btn primary launch-btn', text: '🚀 Startujemy – otwórz pobieranie' });
    go.addEventListener('click', () => {
      const announce = on.checked ? { title: title.value, text: text.value, buttonLabel: d.buttonLabel, buttonUrl: d.buttonUrl, ping: ping.value, confirmEveryone: ping.value === 'everyone' } : null;
      const sure = 'Startujemy? Pobieranie Hammer Launchera ' + (p.release ? p.release.version + ' ' : '') + 'otworzy się dla wszystkich' + (announce ? ', a na Discordzie pojawi się ogłoszenie' + (announce.ping === 'everyone' ? ' z @everyone' : '') : '') + '.';
      if (!confirm(sure)) return;
      go.disabled = true;
      core('thinking');
      api('POST', 'premiere/open', { announce })
        .then((data) => {
          celebrate();
          const msg = 'Startujemy! Pobieranie jest otwarte dla wszystkich.' + (data.announced ? ' Ogłoszenie jest na Discordzie.' : '');
          toast('ok', msg + (data.announceError ? ' Ogłoszenie nie wyszło: ' + data.announceError : ''), 10000);
          speak(msg);
          if (onDone) onDone(data);
          refresh();
        })
        .catch((err) => {
          go.disabled = false;
          core('error');
          setTimeout(() => core('idle'), 4000);
          toast('bad', err.message, 8000);
        });
    });
    return el('div', { class: 'start-form' }, [el('label', { class: 'small row check' }, [on, el('span', { text: 'Wyślij ogłoszenie na Discordzie' })]), fields, go]);
  }
  function lockButton(onDone) {
    const b = el('button', { type: 'button', class: 'btn small', text: '🔒 Zablokuj pobieranie do premiery' });
    b.addEventListener('click', () => {
      if (!confirm('Zablokować pobieranie do premiery? Strona pokaże datę premiery zamiast pobierania. Ty i admini dalej pobieracie, a zainstalowane launchery dalej się aktualizują.')) return;
      b.disabled = true;
      api('POST', 'premiere/lock', {})
        .then(() => {
          toast('ok', 'Zablokowane – pobieranie ruszy, gdy powiesz „startujemy”.', 7000);
          if (onDone) onDone();
          refresh();
        })
        .catch((err) => {
          b.disabled = false;
          toast('bad', err.message);
        });
    });
    return b;
  }
  /* ── Panel cards: a change the AI prepared – the owner corrects the fields and clicks „Zrób to”. The page sends it to
     the admin panel's own API (/api/admin/…), with the panel's checks and log line; then the card turns into a note. ── */
  function adminApi(method, route, body) {
    const options = { method, credentials: 'same-origin', headers: { accept: 'application/json' } };
    if (body !== undefined) {
      options.headers['content-type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch('/api/admin/' + route, options).then((res) =>
      res
        .json()
        .catch(() => ({}))
        .then((data) => {
          if (!res.ok) throw Object.assign(new Error(data.error || 'Coś poszło nie tak. Spróbuj ponownie.'), { status: res.status });
          return data;
        }),
    );
  }
  const PANEL_TITLE = { plan: '💎 Hammer+ – cennik', release: '🚀 Publikacja wersji launchera', news: '📰 Aktualność w launcherze', announcement: '📢 Ogłoszenie na Discordzie', alert: '🔔 Komunikat w launcherze', grant: '🎁 Kod Hammer+' };
  const ANN_KIND_LABEL = { ogloszenie: 'Ogłoszenie', aktualizacja: 'Aktualizacja', wydarzenie: 'Wydarzenie', wazne: 'Ważne' };
  const LEVEL_LABEL = { info: 'Informacja', warning: 'Ostrzeżenie', critical: 'Ważne' };
  const money = (amount, currency) => {
    try {
      return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: String(currency || 'eur').toUpperCase() }).format(amount);
    } catch (e) {
      return Number(amount).toFixed(2) + ' ' + String(currency || '').toUpperCase();
    }
  };
  function field(label, input, hint) {
    return el('label', { class: 'pf' }, [el('span', { class: 'pf-label', text: label }), input, hint ? el('span', { class: 'hint', text: hint }) : null]);
  }
  function input(type, value, props) {
    const node = el(type === 'textarea' ? 'textarea' : 'input', Object.assign(type === 'textarea' ? { rows: '4' } : { type }, props || {}));
    node.value = value === undefined || value === null ? '' : String(value);
    return node;
  }
  function checkbox(label, checked) {
    const box = el('input', { type: 'checkbox' });
    box.checked = Boolean(checked);
    return { box, row: el('label', { class: 'small row check' }, [box, el('span', { text: label })]) };
  }
  function select(options, value) {
    const node = el('select', {}, Object.keys(options).map((k) => el('option', { value: k, text: options[k] })));
    node.value = value;
    return node;
  }
  /** → { body: [nodes], summary(), run() → Promise<{ note, extra? }> } for one kind of card. */
  function panelForm(a) {
    const f = a.fields || {};
    if (a.type === 'plan') {
      if (a.op === 'remove') {
        return {
          body: [el('p', { class: 'small', text: 'Plan „' + f.name + '” (' + (f.days ? f.days + ' dni' : 'na zawsze') + ', ' + money(f.price, a.currency) + ') zniknie ze strony – nikt go już nie kupi. Kupione wcześniej kody działają dalej.' })],
          summary: () => 'Usunąć plan „' + f.name + '” z cennika Hammer+?',
          run: () =>
            adminApi('GET', 'plus').then((r) => {
              const plans = r.plans.filter((p) => p.id !== f.id).map((p) => ({ id: p.id, name: p.name, days: p.days, price: p.price }));
              return adminApi('PUT', 'plus/plans', { plans }).then(() => ({ note: 'Usunięto plan „' + f.name + '”' }));
            }),
        };
      }
      const name = input('text', f.name, { maxlength: '60' });
      const days = input('number', f.days, { min: '0', max: '36500', step: '1' });
      const price = input('number', f.price, { min: '0.5', step: '0.01' });
      const plan = () => ({ name: name.value.trim(), days: Number(days.value), price: Math.round(Number(String(price.value).replace(',', '.')) * 100) });
      return {
        body: [el('div', { class: 'pf-grid' }, [field('Nazwa', name), field('Dni (0 = na zawsze)', days), field('Cena (' + String(a.currency || '').toUpperCase() + ')', price)])],
        summary: () => (a.op === 'add' ? 'Dodać plan „' : 'Zapisać plan „') + name.value.trim() + '” – ' + (Number(days.value) ? days.value + ' dni' : 'na zawsze') + ' za ' + money(Number(price.value), a.currency) + '? Pojawi się na stronie od razu.',
        run: () =>
          adminApi('GET', 'plus').then((r) => {
            const plans = r.plans.map((p) => ({ id: p.id, name: p.name, days: p.days, price: p.price }));
            const next = plan();
            if (a.op === 'add') plans.push(next);
            else {
              const i = plans.findIndex((p) => p.id === f.id);
              if (i < 0) throw new Error('Tego planu już nie ma w cenniku – odśwież panel.');
              plans[i] = Object.assign(plans[i], next);
            }
            return adminApi('PUT', 'plus/plans', { plans }).then(() => ({ note: (a.op === 'add' ? 'Dodano plan „' : 'Zmieniono plan „') + next.name + '” – ' + money(next.price / 100, a.currency) }));
          }),
      };
    }
    if (a.type === 'release') {
      const version = input('text', f.version, { maxlength: '40' });
      const notes = input('textarea', f.notes, { maxlength: '2000', placeholder: '– Nowa zakładka…' });
      const discord = checkbox(f.locked ? 'Ogłoś na Discordzie (poczeka na premierę)' : 'Ogłoś nową wersję na Discordzie', f.discord);
      const lock = f.premiereLock ? checkbox('Zablokuj pobieranie do premiery – zespół pobiera od razu, wszyscy po „Startujemy”', true) : null;
      return {
        body: [
          el('p', { class: 'small muted', text: 'Plik: ' + f.file + (f.blockmap ? ' (+ .blockmap)' : '') }),
          el('div', { class: 'pf-grid' }, [field('Wersja', version)]),
          field('Co nowego (pokaże się w launcherze)', notes),
          discord.row,
          lock ? lock.row : null,
          f.locked ? el('p', { class: 'small muted', text: '🔒 Pobieranie czeka na premierę: wersja trafi od razu do zespołu i zainstalowanych launcherów.' }) : null,
        ],
        summary: () => 'Opublikować wersję ' + version.value.trim() + '? Zainstalowane launchery pobiorą ten plik i zaktualizują się do niego – upewnij się, że to przetestowany instalator.',
        run: () =>
          adminApi('POST', 'releases', { version: version.value.trim(), file: f.file, blockmap: f.blockmap || '', notes: notes.value, discord: discord.box.checked, premiereLock: Boolean(lock && lock.box.checked) }).then((r) => ({
            note: 'Opublikowano wersję ' + version.value.trim() + (r.announceHeld ? ' – ogłoszenie na Discordzie poczeka na premierę' : discord.box.checked ? ' i ogłoszono ją na Discordzie' : ''),
          })),
      };
    }
    if (a.type === 'news') {
      const title = input('text', f.title, { maxlength: '120' });
      const body = input('textarea', f.body, { maxlength: '600' });
      const discord = checkbox('Opublikuj też na Discordzie', f.discord);
      return {
        body: [field('Tytuł', title), field('Treść', body), discord.row],
        summary: () => 'Opublikować aktualność „' + title.value.trim() + '” w launcherze' + (discord.box.checked ? ' i na Discordzie' : '') + '?',
        run: () => adminApi('POST', 'news', { title: title.value, body: body.value, discord: discord.box.checked }).then((r) => ({ note: 'Aktualność „' + r.item.title + '” jest w launcherze' + (r.discord ? ' i na Discordzie' : '') })),
      };
    }
    if (a.type === 'announcement') {
      const title = input('text', f.title, { maxlength: '120' });
      const text = input('textarea', f.text, { maxlength: '3500', rows: '6' });
      const kind = select(ANN_KIND_LABEL, f.kind || 'ogloszenie');
      const ping = select({ none: 'bez pingu', role: 'rola 📢 Ogłoszenia', everyone: '@everyone' + (lastLive && lastLive.members ? ' (' + lastLive.members + ' osób)' : '') }, f.ping || 'none');
      return {
        body: [field('Tytuł', title), field('Treść', text), el('div', { class: 'pf-grid' }, [field('Rodzaj', kind), field('Powiadom', ping)])],
        summary: () => 'Wysłać ogłoszenie „' + title.value.trim() + '” na Discordzie' + (ping.value === 'everyone' ? ' z @everyone' : ping.value === 'role' ? ' z pingiem roli' : '') + '?',
        run: () => adminApi('POST', 'announcements', { title: title.value, text: text.value, kind: kind.value, ping: ping.value, confirmEveryone: ping.value === 'everyone' }).then((r) => ({ note: 'Ogłoszenie „' + title.value.trim() + '” jest na Discordzie', url: r.url })),
      };
    }
    if (a.type === 'alert') {
      if (a.op === 'off') {
        return { body: [el('p', { class: 'small', text: 'Pasek komunikatu zniknie z launchera.' })], summary: () => 'Wyłączyć komunikat w launcherze?', run: () => adminApi('DELETE', 'alert').then(() => ({ note: 'Komunikat w launcherze wyłączony' })) };
      }
      const text = input('text', f.text, { maxlength: '240' });
      const level = select(LEVEL_LABEL, f.level || 'info');
      const hours = input('number', f.hours || '', { min: '0', max: '1440', step: '1', placeholder: 'do odwołania' });
      return {
        body: [field('Treść', text), el('div', { class: 'pf-grid' }, [field('Rodzaj', level), field('Ile godzin (puste = do odwołania)', hours)])],
        summary: () => 'Pokazać w launcherze komunikat: „' + text.value.trim() + '”?',
        run: () => adminApi('PUT', 'alert', { text: text.value, level: level.value, hours: Number(hours.value) > 0 ? Number(hours.value) : null }).then(() => ({ note: 'Komunikat w launcherze: „' + text.value.trim() + '”' })),
      };
    }
    if (a.type === 'grant') {
      const nick = input('text', f.nick, { maxlength: '16', autocomplete: 'off', spellcheck: 'false' });
      const days = input('number', f.days, { min: '0', max: '36500', step: '1' });
      return {
        body: [el('div', { class: 'pf-grid' }, [field('Nick Minecraft', nick), field('Dni (0 = na zawsze)', days)])],
        summary: () => 'Wystawić kod Hammer+ dla konta ' + nick.value.trim() + ' (' + (Number(days.value) ? days.value + ' dni' : 'na zawsze') + ')?',
        run: () => adminApi('POST', 'plus/grant', { nick: nick.value.trim(), days: Number(days.value) }).then((r) => ({ note: 'Kod Hammer+ dla ' + r.record.nick + ' wystawiony (' + (Number(days.value) ? days.value + ' dni' : 'na zawsze') + ')', code: r.code })),
      };
    }
    return null;
  }
  function panelCard(a, id, index) {
    const head = el('b', { text: PANEL_TITLE[a.type] || 'Zmiana w panelu' });
    if (a.done) return el('div', { class: 'draft action done' }, [head, el('p', { class: 'small', text: '✓ ' + a.done.note + ' · ' + fmtTime(a.done.at) })]);
    const form = panelForm(a);
    if (!form) return el('div');
    const card = el('div', { class: 'draft action pcard' });
    const error = el('p', { class: 'small bad-text', role: 'alert', hidden: '' });
    const go = el('button', { type: 'button', class: 'btn primary', text: '✓ Zrób to' });
    go.addEventListener('click', () => {
      if (!confirm(form.summary())) return;
      go.disabled = true;
      error.hidden = true;
      core('thinking');
      form
        .run()
        .then((r) => {
          core('idle', subtitle);
          toast('ok', r.note + '.', 7000);
          const after = [head, el('p', { class: 'small', text: '✓ ' + r.note })];
          if (r.code) {
            const copy = el('button', { type: 'button', class: 'btn small', text: 'Kopiuj kod' });
            copy.addEventListener('click', () => navigator.clipboard.writeText(r.code).then(() => toast('ok', 'Skopiowano.'), () => toast('bad', 'Zaznacz kod i skopiuj ręcznie.')));
            after.push(el('p', { class: 'small muted', text: 'Wyślij go graczowi – wpisuje go w launcherze: Hammer+ → „Mam kod”. Kod widzisz tylko teraz.' }), el('code', { class: 'code-box', text: r.code }), el('div', { class: 'row' }, [copy]));
          }
          card.replaceChildren(...after);
          card.classList.add('done');
          if (id) api('POST', 'actions/done', { id, index, note: r.note }).catch(() => null);
          refresh();
        })
        .catch((err) => {
          go.disabled = false;
          core('error');
          setTimeout(() => core('idle', subtitle), 3000);
          error.textContent = err.message;
          error.hidden = false;
        });
    });
    card.append(head, ...form.body.filter(Boolean), error, el('div', { class: 'row' }, [go, el('span', { class: 'muted small', text: 'Możesz najpierw poprawić pola.' })]));
    return card;
  }
  /* ── The bot itself: deploy a new version from GitHub, restart, roll back, the installer from GitHub Actions ── */
  /** Waits until the bot answers again after a restart → onBack(); gives up after 3 minutes → onLost(). */
  function waitForReturn(onBack, onLost) {
    const t0 = Date.now();
    let sawDown = false;
    const tick = () =>
      fetch('/api/agent/me', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        })
        .then(() => {
          if (sawDown || Date.now() - t0 > 25000) onBack();
          else setTimeout(tick, 2000);
        })
        .catch(() => {
          sawDown = true;
          if (Date.now() - t0 > 180000) onLost();
          else setTimeout(tick, 2500);
        });
    setTimeout(tick, 3500);
  }
  /** Follows a background job (deploy / installer) → resolves with its result, rejects with its error. */
  function followJob(name, onStep) {
    return new Promise((resolve, reject) => {
      const tick = () =>
        api('GET', 'bot/job')
          .then((j) => {
            const job = j[name];
            if (!job) return reject(new Error('Zadanie zniknęło – odśwież stronę.'));
            if (job.state === 'running') {
              onStep(job.step);
              return setTimeout(tick, 1500);
            }
            return job.state === 'done' ? resolve(job.result) : reject(new Error(job.error || 'Nie udało się.'));
          })
          .catch(() => setTimeout(tick, 3000)); // a restart in between – try again
      setTimeout(tick, 800);
    });
  }
  const RESTART_NOTE = { panel: 'Restart przez panel WispByte.', exit: 'Bot zakończy proces, a panel WispByte uruchomi go ponownie (gdyby nie wrócił w ciągu minuty – kliknij „Start” w panelu).' };
  /** A card for the bot – in the conversation (id, index: to keep „done”) or in the side card (no id). */
  function botCard(a, id, index) {
    const titles = { deploy: '🔄 Nowa wersja bota', restart: '🔁 Restart bota', rollback: '↩️ Cofnij ostatnie wdrożenie', installer: '📥 Instalator launchera z GitHuba' };
    const head = el('b', { text: titles[a.op] || 'Bot' });
    if (a.done) return el('div', { class: 'draft action done' }, [head, el('p', { class: 'small', text: '✓ ' + a.done.note + ' · ' + fmtTime(a.done.at) })]);
    const card = el('div', { class: 'draft action pcard bot-action' });
    const status = el('p', { class: 'small muted step', hidden: '' });
    const error = el('pre', { class: 'small bad-text err-box', role: 'alert', hidden: '' });
    const body = [];
    let label = '';
    let sure = '';
    if (a.op === 'deploy') {
      body.push(el('p', { class: 'small', text: (a.unknown ? 'Wersja na serwerze nie jest znana (wgrana z ZIP-a) – najnowsze zmiany:' : 'Co przyjdzie:') }));
      body.push(el('ul', { class: 'commits' }, (a.pending || []).map((c) => el('li', {}, [el('code', { text: c.short }), ' ' + c.message]))));
      body.push(el('p', { class: 'small muted', text: 'Przed podmianą bot sprawdzi nową wersję (npm run check) – gdy coś jest nie tak, nic się nie zmieni. ' + (RESTART_NOTE[a.restart] || '') }));
      label = '🔄 Wdróż i zrestartuj';
      sure = 'Wdrożyć wersję ' + a.short + ' i zrestartować bota? Strona i bot Discord znikną na kilkanaście sekund.';
    } else if (a.op === 'restart') {
      body.push(el('p', { class: 'small muted', text: 'Bot i strona znikną na kilkanaście sekund. ' + (RESTART_NOTE[a.restart] || '') }));
      label = '🔁 Zrestartuj';
      sure = 'Zrestartować bota? Strona i bot Discord znikną na kilkanaście sekund.';
    } else if (a.op === 'rollback') {
      body.push(el('p', { class: 'small muted', text: 'Pliki sprzed ostatniego wdrożenia wrócą, potem restart.' }));
      label = '↩️ Cofnij i zrestartuj';
      sure = 'Cofnąć ostatnie wdrożenie i zrestartować bota?';
    } else if (a.op === 'installer') {
      const f = a.artifact || {};
      body.push(el('p', { class: 'small', text: 'Zbudowany ' + fmtTime(f.at) + ' z commita ' + (f.sha || '?') + (f.size ? ' · ' + Math.round(f.size / 1048576) + ' MB (paczka)' : '') + '.' }));
      body.push(el('p', { class: 'small muted', text: 'Bot pobierze go z GitHub Actions prosto na serwer. Potem pojawi się karta publikacji wersji.' }));
      label = '📥 Pobierz na serwer';
      sure = 'Pobrać instalator z GitHuba na serwer? (Opublikujesz go osobnym kliknięciem.)';
    }
    const go = el('button', { type: 'button', class: 'btn primary', text: label });
    const finish = (note) => {
      card.replaceChildren(head, el('p', { class: 'small', text: '✓ ' + note }));
      card.classList.add('done');
      if (id) api('POST', 'actions/done', { id, index, note }).catch(() => null);
    };
    const failed = (err) => {
      go.disabled = false;
      status.hidden = true;
      core('error');
      setTimeout(() => core('idle', subtitle), 3000);
      error.textContent = err.message;
      error.hidden = false;
    };
    const comeBack = (doneNote) => {
      status.textContent = '⏳ Bot się restartuje – czekam, aż wróci…';
      status.hidden = false;
      core('thinking', 'Restart…');
      waitForReturn(
        () => {
          core('idle', subtitle);
          if (!$('bot-slot').contains(card)) $('bot-slot').replaceChildren(); // a side card opened before is out of date now
          api('GET', 'bot')
            .then((b) => finish(doneNote + (b.current ? ' – działa wersja ' + b.current.short : '')))
            .catch(() => finish(doneNote));
          toast('ok', 'Bot wrócił po restarcie.', 6000);
          refresh();
        },
        () => failed(new Error('Bot nie wrócił w ciągu 3 minut. Zajrzyj do konsoli w panelu WispByte – ewentualnie kliknij „Start”.')),
      );
    };
    go.addEventListener('click', () => {
      if (!confirm(sure)) return;
      go.disabled = true;
      error.hidden = true;
      status.hidden = false;
      status.textContent = '⏳ Zaczynam…';
      core('thinking');
      if (a.op === 'deploy') {
        api('POST', 'bot/deploy', { sha: a.sha })
          .then(() => followJob('deploy', (step) => (status.textContent = '⏳ ' + step)))
          .then((r) => comeBack('Wdrożono ' + r.short + ' (' + r.changed + ' zmienionych, ' + r.added + ' nowych plików)' + (r.warn ? ' – ' + r.warn : '')))
          .catch(failed);
      } else if (a.op === 'restart') {
        api('POST', 'bot/restart').then(() => comeBack('Bot zrestartowany')).catch(failed);
      } else if (a.op === 'rollback') {
        api('POST', 'bot/rollback').then((r) => comeBack('Cofnięto wdrożenie ' + String(r.undone).slice(0, 7))).catch(failed);
      } else if (a.op === 'installer') {
        api('POST', 'bot/installer', { id: a.artifact && a.artifact.id })
          .then(() => followJob('installer', (step) => (status.textContent = '⏳ ' + step)))
          .then((r) => {
            core('idle', subtitle);
            finish('Na serwerze: ' + r.files.join(', '));
            if (r.action) card.after(panelCard(r.action, null, 0));
            else if (r.note) toast('bad', r.note, 9000);
          })
          .catch(failed);
      }
    });
    card.append(head, ...body, status, error, el('div', { class: 'row' }, [go]));
    return card;
  }
  /** The side card „Bot na serwerze”: the version, and the buttons that work without the AI. */
  function renderBot(bot) {
    if (!bot) return;
    $('bot-badge').className = 'badge ' + (bot.current ? 'ok' : '');
    $('bot-badge').textContent = bot.current ? bot.current.short : 'wersja z ZIP-a';
    $('bot-note').textContent = bot.current ? bot.current.message + ' · wdrożona ' + fmtTime(bot.current.at) : 'Wersja nieznana – wgrana ręcznie. Pierwsze wdrożenie z tej strony ją zapamięta.';
    $('bot-installer').hidden = !bot.installer;
  }
  function sideCard(build) {
    const slot = $('bot-slot');
    slot.replaceChildren(el('p', { class: 'small muted', text: 'Sprawdzam…' }));
    build()
      .then((card) => slot.replaceChildren(card))
      .catch((err) => slot.replaceChildren(el('p', { class: 'small bad-text', text: err.message })));
  }
  function wireBot() {
    $('bot-check').addEventListener('click', () =>
      sideCard(() =>
        api('GET', 'bot?fresh=1').then((b) => {
          const g = b.github || {};
          if (g.error) throw new Error(g.error);
          if (g.upToDate) return el('p', { class: 'small', text: '✓ Bot działa na najnowszej wersji (' + g.latest.short + ').' });
          if (!g.latest) return el('p', { class: 'small muted', text: 'Na GitHubie nie ma zmian bota.' });
          return botCard({ kind: 'bot', op: 'deploy', sha: g.latest.sha, short: g.latest.short, pending: g.pending, unknown: g.unknown, restart: g.restart });
        }),
      ),
    );
    $('bot-restart').addEventListener('click', () => sideCard(() => Promise.resolve(botCard({ kind: 'bot', op: 'restart', restart: (lastLive && lastLive.bot && lastLive.bot.restart) || 'exit' }))));
    $('bot-installer').addEventListener('click', () => ask('Pobierz najnowszy instalator launchera z GitHuba na serwer.'));
  }
  /** A button the AI prepared under its answer. */
  function actionCard(a) {
    const p = (lastLive && lastLive.premiere) || {};
    const card = el('div', { class: 'draft action' });
    const done = (text) => card.replaceChildren(el('b', { text }));
    if (a.kind === 'open') {
      if (p.locked === false && p.openedAt) return el('div', { class: 'draft action' }, [el('b', { text: '🚀 Premiera wystartowała ' + fmtTime(p.openedAt) })]);
      card.append(el('b', { text: '🚀 Start premiery' }), el('p', { class: 'small muted', text: 'Sprawdź ogłoszenie – możesz je poprawić albo wyłączyć.' }), startForm(() => done('🚀 Wystartowało – pobieranie otwarte.')));
    } else {
      if (p.locked) return el('div', { class: 'draft action' }, [el('b', { text: '🔒 Pobieranie jest zablokowane do premiery' })]);
      card.append(el('b', { text: '🔒 Blokada do premiery' }), lockButton(() => done('🔒 Zablokowane do premiery.')));
    }
    return card;
  }
  function celebrate() {
    core('speaking', 'Premiera! 🚀');
    const layer = el('div', { class: 'confetti', 'aria-hidden': 'true' });
    for (let i = 0; i < 80; i += 1) layer.appendChild(el('i', { class: 'c' + (i % 5) + ' d' + (i % 7) + ' x' + (i % 10) }));
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 4200);
    setTimeout(() => core('idle', subtitle), 4500);
  }
  function renderPremiere(live) {
    const p = live.premiere;
    const card = $('premiere-card');
    if (!p) return (card.hidden = true);
    card.hidden = false;
    const when = countdown(p);
    const badge = $('premiere-badge');
    badge.className = 'badge ' + (p.locked ? 'warn' : p.openedAt ? 'ok' : '');
    badge.textContent = p.locked ? 'zablokowane do startu' : p.openedAt ? 'wystartowało' : 'pobieranie otwarte';
    $('premiere-title').textContent = p.label ? p.label + (when ? ' · ' + when : '') : 'Data premiery nie jest ustawiona';
    $('premiere-note').textContent = p.locked
      ? 'Strona pokazuje datę premiery zamiast pobierania. Ty i admini pobieracie normalnie. Powiedz mi „startujemy” albo kliknij poniżej.'
      : p.openedAt
        ? 'Pobieranie otwarte od ' + fmtTime(p.openedAt) + '. Gratulacje! 🎉'
        : 'Pobieranie nie ma blokady – kto wejdzie na stronę, może pobrać launcher' + (p.release ? '' : ' (gdy wgrasz wersję)') + '.';
    const items = live.checklist || [];
    $('checklist').replaceChildren(
      ...items.map((c) =>
        el('li', { class: 'check-' + String(c.ok) }, [el('span', { class: 'mark', 'aria-hidden': 'true', text: CHECK[String(c.ok)] }), el('span', { class: 'grow' }, [el('span', { text: c.label }), c.hint && c.ok !== true ? el('span', { class: 'hint', text: c.hint }) : null])]),
      ),
    );
    const box = $('premiere-actions');
    const key = [p.locked, Boolean(p.release), Boolean(p.openedAt)].join('/');
    if (box.dataset.key === key) return; // the same state: the form (and what the owner typed in it) stays
    box.dataset.key = key;
    if (p.locked && p.release) box.replaceChildren(startForm());
    else if (p.locked) box.replaceChildren(el('p', { class: 'muted small', text: 'Najpierw wgraj instalator w Panelu admina → Wersje launchera – potem możesz wystartować.' }));
    else if (!p.openedAt) box.replaceChildren(lockButton());
    else box.replaceChildren();
    const sub = p.locked ? 'Premiera ' + (when || p.label || '') : p.openedAt ? 'Po premierze 🚀' : null;
    if (sub && $('core').dataset.state === 'idle') $('core-sub').textContent = subtitle + ' · ' + sub;
  }

  /* ── tasks for Claude Code ── */
  function createTask(text) {
    return api('POST', 'tasks', { text })
      .then((data) => {
        const w = data.wake || {};
        toast('ok', w.fired ? 'Zadanie ' + data.task.id + ' wysłane – Claude Code już nad nim siedzi.' : 'Zadanie ' + data.task.id + ' zapisane. ' + wakeWhy(w.reason), 7000);
        refresh();
        return data;
      })
      .catch((err) => {
        toast('bad', err.message);
        throw err;
      });
  }
  function wakeWhy(reason) {
    if (reason === 'limit') return 'Dzisiejszy limit pobudek się skończył – Claude Code weźmie je przy najbliższym przeglądzie.';
    if (reason === 'error') return 'Nie udało się obudzić Claude Code (sprawdź AGENT_FIRE_URL / AGENT_FIRE_TOKEN) – weźmie je przy najbliższym przeglądzie.';
    return 'Claude Code weźmie je przy najbliższym przeglądzie (8:37 albo 20:37).';
  }
  function taskAction(task, action) {
    if (action === 'reject' && !confirm('Odrzucić propozycję do zadania ' + task.id + '?')) return;
    if (action === 'cancel' && !confirm('Anulować zadanie ' + task.id + '?')) return;
    api('POST', 'tasks/' + task.id + '/' + action, {})
      .then((data) => {
        if (action === 'approve') toast('ok', data.wake && data.wake.fired ? 'Zatwierdzone – Claude Code wprowadza zmiany.' : 'Zatwierdzone. ' + wakeWhy(data.wake && data.wake.reason), 7000);
        refresh();
      })
      .catch((err) => toast('bad', err.message));
  }
  const WHO = { owner: 'Ty', claude: 'Claude Code' };
  function renderTasks(tasks) {
    const list = $('tasks');
    list.replaceChildren();
    if (!tasks.length) {
      list.appendChild(el('li', { class: 'muted small', text: 'Brak zadań. Napisz wyżej, co zrobić – albo poproś Hammer AI o szkic.' }));
      return;
    }
    tasks.slice(0, 12).forEach((t) => {
      const last = [...t.log].reverse().find((l) => l.who === 'claude');
      const actions = [];
      if (t.state === 'proposal') {
        actions.push(el('button', { type: 'button', class: 'btn small primary', text: 'Zatwierdź', onclick: () => taskAction(t, 'approve') }));
        actions.push(el('button', { type: 'button', class: 'btn small danger', text: 'Odrzuć', onclick: () => taskAction(t, 'reject') }));
      } else if (['queued', 'working'].includes(t.state)) {
        actions.push(el('button', { type: 'button', class: 'btn small', text: 'Anuluj', onclick: () => taskAction(t, 'cancel') }));
      }
      if (t.session) actions.push(el('a', { class: 'btn small', href: t.session, target: '_blank', rel: 'noopener', text: 'Rozmowa Claude Code' }));
      list.appendChild(
        el('li', { class: 'task ' + t.state }, [
          el('div', { class: 'head' }, [el('span', { class: 'id', text: t.id }), el('span', { class: 'state ' + t.state, text: t.stateLabel }), el('span', { class: 'muted right', text: ago(t.updatedAt) })]),
          el('div', { class: 'text', text: t.text }),
          last ? el('div', { class: 'last' }, [el('b', { text: 'Claude Code: ' }), rich(last.text)]) : null,
          t.commit ? el('div', { class: 'small muted', text: 'Commit ' + t.commit }) : null,
          actions.length ? el('div', { class: 'actions' }, actions) : null,
          t.log.length > 1
            ? el('details', {}, [
                el('summary', { text: 'Historia (' + t.log.length + ')' }),
                el('ol', { class: 'log' }, t.log.map((l) => el('li', { class: l.who }, [el('b', { text: (WHO[l.who] || l.who) + ' · ' + fmtTime(l.at) + ': ' }), l.text]))),
              ])
            : null,
        ]),
      );
    });
  }

  /* ── the project live ── */
  const SERVICE = { ok: 'działa', degraded: 'wolno', down: 'awaria', unknown: 'brak danych' };
  function render(live) {
    const first = !lastLive;
    lastLive = live;
    renderPremiere(live);
    renderBot(live.bot);
    if (first && (!messages.length || messages.some((m) => m.actions && m.actions.length))) renderChat(); // the welcome and the AI's buttons need the live data
    // Claude Code
    const c = live.claude || {};
    const proposals = (live.tasks || []).filter((t) => t.state === 'proposal').length;
    $('claude-badge').className = 'badge ' + (proposals ? 'warn' : c.wake ? 'ok' : '');
    $('claude-badge').textContent = proposals ? proposals + ' czeka na Ciebie' : c.wake ? 'połączony' : 'przeglądy 2× dziennie';
    $('claude-note').textContent = c.wake
      ? 'Zadanie od razu budzi Claude Code (Twój plan Claude). Najpierw dostajesz plan – kod zmienia się dopiero po „Zatwierdź”.'
      : 'Pobudka nie jest ustawiona (AGENT_FIRE_URL / AGENT_FIRE_TOKEN w .env) – zadania Claude Code weźmie przy przeglądzie o 8:37 i 20:37.' + (c.inbox ? '' : ' Brakuje też AGENT_INBOX_TOKEN – bez niego Claude Code nie zobaczy zadań.');
    renderTasks(live.tasks || []);

    // services
    const s = live.services || { list: [] };
    const overall = s.list.length && s.list.every((x) => x.state === 'unknown') ? 'unknown' : s.overall; // (before the first checks)
    $('services-badge').className = 'badge ' + (overall === 'ok' ? 'ok' : overall === 'down' ? 'bad' : overall === 'degraded' ? 'warn' : '');
    $('services-badge').textContent = overall === 'ok' ? 'wszystko działa' : overall === 'down' ? 'awaria' : overall === 'degraded' ? 'utrudnienia' : 'brak danych';
    $('services').replaceChildren(...s.list.map((x) => el('li', {}, [el('span', { class: 'dot ' + x.state }), el('span', { class: 'grow', text: x.label }), el('span', { class: 'muted small', text: SERVICE[x.state] || x.state })])));

    // launcher
    const n = live.launcher || {};
    const num = (value, label) => el('div', { class: 'num' }, [el('b', { text: value === null || value === undefined ? '–' : String(value) }), el('span', { text: label })]);
    $('nums').replaceChildren(num(n.downloadsToday, 'pobrania dziś'), num(n.downloads7, 'pobrania 7 dni'), num(n.playing, 'teraz w grze'), num(n.startsToday, 'uruchomienia dziś'), num(n.starts7, 'uruch. 7 dni'), num(n.plusActive, 'Hammer+ aktywne'));
    const more = ['Wersja: ' + (n.release || '–'), 'konta: ' + (n.accounts ?? '–')];
    if (n.unreadMessages) more.push('nieprzeczytane wiadomości: ' + n.unreadMessages);
    if (n.galleryWaiting) more.push('zdjęcia do sprawdzenia: ' + n.galleryWaiting);
    $('nums-more').textContent = more.join(' · ');

    // players' reports
    const r = live.reports || { topics: [], alerts: [] };
    const box = $('reports');
    box.replaceChildren();
    if (!r.total) box.appendChild(el('p', { class: 'muted small', text: 'Cisza – nikt nie zgłaszał problemów.' }));
    else {
      box.appendChild(el('p', { class: 'small', text: r.total + ' zgłoszeń' }));
      box.appendChild(el('ul', { class: 'topics' }, r.topics.map((t) => el('li', {}, [el('span', { text: t.label }), el('b', { text: String(t.count) })]))));
    }
    if (r.alerts.length) box.appendChild(el('ul', { class: 'alerts' }, r.alerts.map((a) => el('li', { text: '⚠ ' + a.label + ' – ' + a.count + ' w ' + a.minutes + ' min · ' + fmtTime(a.at) }))));
    if (r.outages && r.outages.length) box.appendChild(el('p', { class: 'muted small', text: 'Awarie usług: ' + r.outages.map((o) => o.label).join(', ') }));

    // Minecraft
    const mc = live.minecraft;
    $('minecraft').replaceChildren(
      ...(mc
        ? [el('div', { class: 'row' }, [el('span', { text: 'Wydanie' }), el('b', { class: 'right', text: mc.release || '–' })]), el('div', { class: 'row' }, [el('span', { text: 'Wersja testowa' }), el('b', { class: 'right', text: mc.snapshot || '–' })]), el('p', { class: 'muted small', text: 'Mojang · ' + (mc.snapshotAt ? 'test z ' + fmtTime(mc.snapshotAt) : '') })]
        : [el('span', { class: 'muted small', text: 'Sprawdzam u Mojang…' })]),
    );

    // CI
    const ci = live.ci;
    const runs = $('runs');
    runs.replaceChildren();
    if (!ci) runs.appendChild(el('li', { class: 'muted small', text: 'Sprawdzam na GitHubie…' }));
    else {
      $('ci-link').hidden = false;
      $('ci-link').href = 'https://github.com/' + ci.repo + '/actions';
      ci.runs.forEach((x) => {
        const state = x.status !== 'completed' ? 'degraded' : x.conclusion === 'success' ? 'ok' : x.conclusion === 'skipped' || x.conclusion === 'cancelled' ? 'unknown' : 'down';
        runs.appendChild(
          el('li', {}, [
            el('span', { class: 'dot ' + state, title: x.status !== 'completed' ? 'w toku' : x.conclusion || '' }),
            x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener', text: x.title || x.name }) : el('span', { text: x.title || x.name }),
            el('span', { class: 'sub', text: x.name + ' · ' + x.branch + ' · ' + ago(x.at) }),
          ]),
        );
      });
    }
    $('updated').textContent = 'Odświeżone ' + fmtTime(live.at) + ' · co 20 s';
  }
  let timer = null;
  function refresh() {
    return api('GET', 'live')
      .then(render)
      .catch((err) => {
        if (err.status === 401 || err.status === 403) location.reload();
      });
  }
  function poll() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 20000);
  }

  /* ── start ── */
  function gate(title, text, login) {
    $('gate-title').textContent = title;
    $('gate-text').textContent = text;
    $('gate-login').hidden = !login;
  }
  api('GET', 'me')
    .then((me) => {
      $('gate').hidden = true;
      $('app').hidden = false;
      $('who').replaceChildren(...[me.user.avatar ? el('img', { src: me.user.avatar, alt: '' }) : null, el('span', { text: me.user.name })].filter(Boolean));
      meName = me.user.name || '';
      subtitle = me.ai.ready ? 'Hammer AI · ' + me.ai.label : 'Hammer AI';
      core('idle', subtitle);
      if (!me.ai.ready) {
        $('ai-off').hidden = false;
        $('ai-off').textContent = 'Rozmowa potrzebuje modelu AI bota: wpisz GROQ_API_KEY w .env (darmowy klucz z console.groq.com) i uruchom bota ponownie. Panel na żywo i zadania dla Claude Code działają już teraz.';
      }
      if (Recognition) $('mic').hidden = false;
      setVoice(voiceOn);
      api('GET', 'chat')
        .then((data) => {
          messages = data.messages || [];
          renderChat();
        })
        .catch(() => null);
      refresh();
      poll();
    })
    .catch((err) => {
      if (err.status === 401) gate('Hammer AI', 'Zaloguj się przez Discord – Hammer AI jest tylko dla właściciela serwera.', true);
      else if (err.status === 403) gate('Brak dostępu', err.message, false);
      else gate('Hammer AI', err.message, false);
    });

  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    e.preventDefault();
    $('ask').focus();
  });
  $('composer').addEventListener('submit', (e) => {
    e.preventDefault();
    ask($('ask').value);
  });
  $('ask').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      ask($('ask').value);
    }
  });
  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ask]');
    if (b) ask(b.dataset.ask);
  });
  $('mic').addEventListener('click', listen);
  $('voice').addEventListener('click', () => {
    setVoice(!voiceOn);
    toast('ok', voiceOn ? 'Odpowiedzi będą czytane na głos.' : 'Czytanie na głos wyłączone.', 2500);
  });
  $('clear-chat').addEventListener('click', () => {
    if (!confirm('Wyczyścić całą rozmowę z Hammer AI?')) return;
    api('DELETE', 'chat')
      .then(() => {
        messages = [];
        renderChat();
      })
      .catch((err) => toast('bad', err.message));
  });
  wireBot();
  $('task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('task-text').value.trim();
    if (!text) return;
    createTask(text)
      .then(() => ($('task-text').value = ''))
      .catch(() => null);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('app').hidden) refresh();
  });
  if (window.speechSynthesis) window.speechSynthesis.getVoices(); // (Chrome loads the voices on the first ask)
})();
